import { STRENGTH_WEIGHTS, UNIT_BY_GROUP, type SquadUnit } from '@/config/squadRules'
import type { Formation, FormationSlot } from '@/data/formations'
import type { Attributes, Player } from '@/types/player'
import { positionGroup } from '@/utils/playerRating'
import { assessPlayer, isRegisteredFit, type Assessment } from '@/utils/positionFit'

export type SlotAssignments = Record<string, string | null | undefined>

export interface LineupEntry {
    slot: FormationSlot
    player: Player | null
    assessment: Assessment | null
}

export interface SquadAnalysis {
    filled: number
    total: number
    complete: boolean
    averageBase: number | null
    averageEffective: number | null
    positionFit: number | null
    outOfPosition: number
}

export type SquadStrength = Record<SquadUnit, number | null>

export type StrengthTier = 'elite' | 'strong' | 'solid' | 'weak'

/** Display-only colour bands for unit ratings, highest first. Does not affect any rating calculation. */
export const STRENGTH_TIERS: readonly { tier: StrengthTier; min: number }[] = [
    { tier: 'elite', min: 80 },
    { tier: 'strong', min: 70 },
    { tier: 'solid', min: 60 },
    { tier: 'weak', min: 0 }
]

export const strengthTier = (value: number): StrengthTier => STRENGTH_TIERS.find(({ min }) => value >= min)?.tier ?? 'weak'

export interface SquadSnapshot {
    formationId: string
    starters: {
        slotId: string
        position: FormationSlot['position']
        playerId: string | null
        baseOverall: number | null
        effectiveOverall: number | null
        fit: Assessment['fit'] | null
        multiplier: number | null
        attributes: Attributes | null
        traits: string[]
    }[]
    bench: { index: number; playerId: string | null; baseOverall: number | null; attributes: Attributes | null; traits: string[] }[]
    captainId: string | null
    analysis: SquadAnalysis
    strength: SquadStrength
}

const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null)

const rounded = (value: number | null) => (value === null ? null : Math.round(value))

export const evaluateLineup = (formation: Formation, slots: SlotAssignments, roster: ReadonlyMap<string, Player>): LineupEntry[] =>
    formation.slots.map((slot) => {
        const player = roster.get(slots[slot.id] ?? '') ?? null
        return { slot, player, assessment: player ? assessPlayer(player, slot.position) : null }
    })

const assigned = (entries: LineupEntry[]) => entries.filter((entry): entry is LineupEntry & { player: Player; assessment: Assessment } => Boolean(entry.player && entry.assessment))

export const analyseLineup = (entries: LineupEntry[]): SquadAnalysis => {
    const starters = assigned(entries)
    const fit = average(starters.map(({ assessment }) => assessment.multiplier))
    return {
        filled: starters.length,
        total: entries.length,
        complete: entries.length > 0 && starters.length === entries.length,
        averageBase: rounded(average(starters.map(({ assessment }) => assessment.base))),
        averageEffective: rounded(average(starters.map(({ assessment }) => assessment.effective))),
        positionFit: fit === null ? null : Math.round(fit * 100),
        outOfPosition: starters.filter(({ assessment }) => !isRegisteredFit(assessment.fit)).length
    }
}

export const unitScore = (attributes: Attributes, unit: SquadUnit) => {
    const weights = Object.entries(STRENGTH_WEIGHTS[unit]) as [keyof Attributes, number][]
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0)
    return weights.reduce((sum, [key, weight]) => sum + attributes[key] * weight, 0) / total
}

export const lineupStrength = (entries: LineupEntry[]): SquadStrength => {
    const scores: Record<SquadUnit, number[]> = { attack: [], midfield: [], defence: [], goalkeeping: [] }
    assigned(entries).forEach(({ slot, player, assessment }) => {
        const unit = UNIT_BY_GROUP[positionGroup(slot.position)]
        scores[unit].push(unitScore(player.attributes, unit) * assessment.multiplier)
    })
    return { attack: rounded(average(scores.attack)), midfield: rounded(average(scores.midfield)), defence: rounded(average(scores.defence)), goalkeeping: rounded(average(scores.goalkeeping)) }
}

export const buildSquadSnapshot = ({ formation, slots, bench, captainId, roster }: { formation: Formation; slots: SlotAssignments; bench: readonly (string | null)[]; captainId: string | null; roster: ReadonlyMap<string, Player> }): SquadSnapshot => {
    const entries = evaluateLineup(formation, slots, roster)
    const starterIds = new Set(entries.flatMap((entry) => (entry.player ? [entry.player.id] : [])))
    return {
        formationId: formation.id,
        starters: entries.map(({ slot, player, assessment }) => ({
            slotId: slot.id,
            position: slot.position,
            playerId: player?.id ?? null,
            baseOverall: player?.overall ?? null,
            effectiveOverall: assessment?.effective ?? null,
            fit: assessment?.fit ?? null,
            multiplier: assessment?.multiplier ?? null,
            attributes: player ? { ...player.attributes } : null,
            traits: player ? [...player.traits] : []
        })),
        bench: bench.map((id, index) => {
            const player = id ? roster.get(id) ?? null : null
            return { index, playerId: player?.id ?? null, baseOverall: player?.overall ?? null, attributes: player ? { ...player.attributes } : null, traits: player ? [...player.traits] : [] }
        }),
        captainId: captainId && starterIds.has(captainId) ? captainId : null,
        analysis: analyseLineup(entries),
        strength: lineupStrength(entries)
    }
}
