import { BENCH_SIZE, DEFAULT_FORMATION_ID, findFormation, FORMATIONS } from '@/data/formations'

export interface SavedLineup {
    formationId: string
    slots: Record<string, string>
    bench: (string | null)[]
    captainId: string | null
}

export interface RestoredLineup extends SavedLineup {
    missing: number
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export const serializeLineup = ({ formationId, slots, bench, captainId }: { formationId: string; slots: Record<string, string | null | undefined>; bench: readonly (string | null)[]; captainId: string | null }): SavedLineup => ({
    formationId,
    slots: Object.fromEntries(Object.entries(slots).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0)),
    bench: [...bench],
    captainId
})

export const restoreLineup = (saved: unknown, knownPlayerIds: ReadonlySet<string>): RestoredLineup | null => {
    if (!isRecord(saved)) return null
    const formationId = typeof saved.formationId === 'string' && FORMATIONS.some((formation) => formation.id === saved.formationId) ? saved.formationId : DEFAULT_FORMATION_ID
    const formation = findFormation(formationId)
    const savedSlots = isRecord(saved.slots) ? saved.slots : {}
    const savedBench = Array.isArray(saved.bench) ? saved.bench : []
    const seen = new Set<string>()
    let missing = 0

    const accept = (value: unknown) => {
        if (typeof value !== 'string' || !value) return null
        if (!knownPlayerIds.has(value)) {
            missing += 1
            return null
        }
        if (seen.has(value)) return null
        seen.add(value)
        return value
    }

    const slots: Record<string, string> = {}
    formation.slots.forEach((slot) => {
        const id = accept(savedSlots[slot.id])
        if (id) slots[slot.id] = id
    })
    const bench = Array.from({ length: BENCH_SIZE }, (_, index) => accept(savedBench[index]))
    const starters = new Set(Object.values(slots))
    const captainId = typeof saved.captainId === 'string' && starters.has(saved.captainId) ? saved.captainId : null

    return { formationId, slots, bench, captainId, missing }
}
