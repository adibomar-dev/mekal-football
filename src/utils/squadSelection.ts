import { AUTO_PICK } from '@/config/squadRules'
import type { Formation } from '@/data/formations'
import type { Player } from '@/types/player'
import { assessPlayer, FIT_RANK, type Assessment } from '@/utils/positionFit'

export type CandidateSort = 'fit' | 'effective' | 'base' | 'name'

export const CANDIDATE_SORTS: { id: CandidateSort; label: string }[] = [
    { id: 'fit', label: 'Best fit' },
    { id: 'effective', label: 'Effective OVR' },
    { id: 'base', label: 'Base OVR' },
    { id: 'name', label: 'Name' }
]

const byName = (a: Player, b: Player) => a.name.localeCompare(b.name)

export type Availability = 'available' | 'starting' | 'bench' | 'all'

export const AVAILABILITY_TABS: { id: Availability; label: string }[] = [
    { id: 'available', label: 'Available' },
    { id: 'starting', label: 'Starting XI' },
    { id: 'bench', label: 'Bench' },
    { id: 'all', label: 'All' }
]

type PoolRow = { player: Player; location: { kind: 'slot' | 'bench' } | null }
type PositionGroupFilter = Player['positionGroup'] | 'ALL'

export const availabilityOf = (location: PoolRow['location']): Exclude<Availability, 'all'> => (!location ? 'available' : location.kind === 'slot' ? 'starting' : 'bench')

export const matchesSearch = (player: Player, query: string) => {
    const needle = query.trim().toLowerCase()
    if (!needle) return true
    return [player.name, player.nickname, player.position, ...player.profile.secondaryPositions].some((field) => field?.toLowerCase().includes(needle))
}

export const filterPool = <T extends PoolRow>(rows: T[], { availability, group, query }: { availability: Availability; group: PositionGroupFilter; query: string }) =>
    rows.filter(({ player, location }) =>
        (availability === 'all' || availabilityOf(location) === availability) &&
        (group === 'ALL' || player.positionGroup === group) &&
        matchesSearch(player, query))

export const availabilityCounts = (rows: PoolRow[]) =>
    rows.reduce<Record<Availability, number>>((counts, { location }) => {
        counts[availabilityOf(location)] += 1
        counts.all += 1
        return counts
    }, { available: 0, starting: 0, bench: 0, all: 0 })

export const groupCounts = (rows: PoolRow[], availability: Availability, query: string) =>
    filterPool(rows, { availability, group: 'ALL', query }).reduce<Record<PositionGroupFilter, number>>((counts, { player }) => {
        counts[player.positionGroup] += 1
        counts.ALL += 1
        return counts
    }, { ALL: 0, FWD: 0, MID: 0, DEF: 0, GK: 0 })

export const sortCandidates = <T extends { player: Player; assessment: Assessment | null }>(rows: T[], sort: CandidateSort = 'fit') => {
    const effective = (row: T) => row.assessment?.effective ?? row.player.overall
    const rank = (row: T) => (row.assessment ? FIT_RANK[row.assessment.fit] : 0)
    const compare: Record<CandidateSort, (a: T, b: T) => number> = {
        fit: (a, b) => rank(a) - rank(b) || effective(b) - effective(a) || byName(a.player, b.player),
        effective: (a, b) => effective(b) - effective(a) || rank(a) - rank(b) || byName(a.player, b.player),
        base: (a, b) => b.player.overall - a.player.overall || byName(a.player, b.player),
        name: (a, b) => byName(a.player, b.player)
    }
    return [...rows].sort(compare[sort])
}

const DISALLOWED = Number.NEGATIVE_INFINITY

export const pickScore = (player: Player, position: Formation['slots'][number]['position']) => {
    const assessment = assessPlayer(player, position)
    if (AUTO_PICK.excluded.includes(assessment.fit)) return DISALLOWED
    return assessment.effective + AUTO_PICK.fitBonus[assessment.fit]
}

export const solveAssignment = (scores: number[][]) => {
    const rows = scores.length
    const cols = scores[0]?.length ?? 0
    const size = Math.max(rows, cols)
    if (!size) return []
    const finite = scores.flat().filter(Number.isFinite)
    const ceiling = (finite.length ? Math.max(...finite) : 0) + 1
    const cost = Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => {
        const score = scores[row]?.[col]
        return score === undefined || !Number.isFinite(score) ? ceiling * 4 : ceiling - score
    }))
    const u = new Array<number>(size + 1).fill(0)
    const v = new Array<number>(size + 1).fill(0)
    const match = new Array<number>(size + 1).fill(0)
    const way = new Array<number>(size + 1).fill(0)
    for (let row = 1; row <= size; row++) {
        match[0] = row
        let col0 = 0
        const minimum = new Array<number>(size + 1).fill(Number.POSITIVE_INFINITY)
        const used = new Array<boolean>(size + 1).fill(false)
        do {
            used[col0] = true
            const row0 = match[col0]!
            let delta = Number.POSITIVE_INFINITY
            let col1 = 0
            for (let col = 1; col <= size; col++) {
                if (used[col]) continue
                const current = cost[row0 - 1]![col - 1]! - u[row0]! - v[col]!
                if (current < minimum[col]!) {
                    minimum[col] = current
                    way[col] = col0
                }
                if (minimum[col]! < delta) {
                    delta = minimum[col]!
                    col1 = col
                }
            }
            for (let col = 0; col <= size; col++) {
                if (used[col]) {
                    u[match[col]!]! += delta
                    v[col]! -= delta
                } else {
                    minimum[col]! -= delta
                }
            }
            col0 = col1
        } while (match[col0] !== 0)
        do {
            const col1 = way[col0]!
            match[col0] = match[col1]!
            col0 = col1
        } while (col0)
    }
    const result = new Array<number | null>(rows).fill(null)
    for (let col = 1; col <= size; col++) {
        const row = match[col]! - 1
        if (row < rows && col - 1 < cols && Number.isFinite(scores[row]![col - 1]!)) result[row] = col - 1
    }
    return result
}

export const autoPickLineup = (formation: Formation, players: readonly Player[]) => {
    const pool = [...players].sort((a, b) => b.overall - a.overall || byName(a, b))
    const scores = formation.slots.map((slot) => pool.map((player) => pickScore(player, slot.position)))
    const picks = solveAssignment(scores)
    return Object.fromEntries(formation.slots.flatMap((slot, index) => {
        const column = picks[index]
        return column === null || column === undefined ? [] : [[slot.id, pool[column]!.id]]
    })) as Record<string, string>
}
