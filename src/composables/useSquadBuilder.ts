import { computed, inject, provide, ref, shallowRef, watch, type InjectionKey, type Ref } from 'vue'
import type { Player } from '@/types/player'
import { BENCH_SIZE, DEFAULT_FORMATION_ID, findFormation } from '@/data/formations'
import { assessPlayer, FIT_LEVELS, isOutOfPosition, OUT_OF_POSITION_QUIP, type Fit } from '@/utils/positionFit'
import { analyseLineup, buildSquadSnapshot, evaluateLineup, lineupStrength } from '@/utils/squadAnalysis'
import { autoPickLineup, sortCandidates, type CandidateSort } from '@/utils/squadSelection'
import { restoreLineup, serializeLineup } from '@/utils/lineupStorage'

export type Target = { kind: 'slot'; id: string } | { kind: 'bench'; index: number }

interface LineupState {
    formationId: string
    slots: Record<string, string | null>
    bench: (string | null)[]
    captainId: string | null
}

const STORAGE_KEY = 'mekal-xi:v1'
const HISTORY_LIMIT = 20
const emptyBench = () => Array.from({ length: BENCH_SIZE }, () => null as string | null)

const sameTarget = (a: Target | null, b: Target | null) => {
    if (!a || !b || a.kind !== b.kind) return false
    return a.kind === 'slot' ? a.id === (b as typeof a).id : a.index === (b as typeof a).index
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

const fitFor = (player: Player, slot: { position: Player['position'] }) => assessPlayer(player, slot.position).fit

export const createSquadBuilder = (players: Ref<Player[]>) => {
    const formationId = ref(DEFAULT_FORMATION_ID)
    const slots = ref<Record<string, string | null>>({})
    const bench = ref<(string | null)[]>(emptyBench())
    const captainId = ref<string | null>(null)
    const suggested = ref(false)
    const target = ref<Target | null>(null)
    const swapFrom = ref<Target | null>(null)
    const notice = ref<string | null>(null)
    const restored = ref(false)
    const history = shallowRef<LineupState[]>([])
    const change = ref<{ id: number; message: string } | null>(null)
    let changeId = 0

    const formation = computed(() => findFormation(formationId.value))
    const roster = computed(() => new Map(players.value.map((player) => [player.id, player])))

    const lineup = computed(() => evaluateLineup(formation.value, slots.value, roster.value).map((entry) => ({ ...entry, fit: entry.assessment?.fit ?? null })))

    const starters = computed(() => lineup.value.flatMap((entry) => (entry.player ? [entry.player] : [])))
    const analysis = computed(() => analyseLineup(lineup.value))
    const strength = computed(() => lineupStrength(lineup.value))
    const filled = computed(() => analysis.value.filled)
    const averageRating = computed(() => analysis.value.averageEffective)
    const snapshot = computed(() => buildSquadSnapshot({ formation: formation.value, slots: slots.value, bench: bench.value, captainId: captainId.value, roster: roster.value }))
    const benchPlayers = computed(() => bench.value.map((id) => (id ? roster.value.get(id) ?? null : null)))
    const captain = computed(() => (captainId.value ? roster.value.get(captainId.value) ?? null : null))

    const occupant = (where: Target) => (where.kind === 'slot' ? slots.value[where.id] ?? null : bench.value[where.index] ?? null)

    const write = (where: Target, playerId: string | null) => {
        if (where.kind === 'slot') slots.value = { ...slots.value, [where.id]: playerId }
        else bench.value = bench.value.map((id, index) => (index === where.index ? playerId : id))
    }

    const locationOf = (playerId: string): Target | null => {
        const slotId = Object.keys(slots.value).find((id) => slots.value[id] === playerId && formation.value.slots.some((slot) => slot.id === id))
        if (slotId) return { kind: 'slot', id: slotId }
        const index = bench.value.indexOf(playerId)
        return index >= 0 ? { kind: 'bench', index } : null
    }

    const keepCaptainValid = () => {
        if (captainId.value && locationOf(captainId.value)?.kind !== 'slot') captainId.value = null
    }

    const touched = () => {
        suggested.value = false
        notice.value = null
    }

    const capture = (): LineupState => ({ formationId: formationId.value, slots: { ...slots.value }, bench: [...bench.value], captainId: captainId.value })

    const record = (before: LineupState, message: string) => {
        history.value = [...history.value, before].slice(-HISTORY_LIMIT)
        change.value = { id: ++changeId, message }
    }

    const canUndo = computed(() => history.value.length > 0)

    const undo = () => {
        const previous = history.value.at(-1)
        if (!previous) return
        history.value = history.value.slice(0, -1)
        formationId.value = previous.formationId
        slots.value = previous.slots
        bench.value = previous.bench
        captainId.value = previous.captainId
        target.value = null
        swapFrom.value = null
        touched()
        change.value = { id: ++changeId, message: 'Change undone.' }
    }

    const nameOf = (playerId: string | null) => (playerId ? roster.value.get(playerId)?.name ?? 'Player' : 'Player')

    const labelOf = (where: Target) => (where.kind === 'bench' ? 'the bench' : formation.value.slots.find((slot) => slot.id === where.id)?.position ?? 'the XI')

    const placeAt = (where: Target, playerId: string) => {
        const from = locationOf(playerId)
        if (sameTarget(from, where)) return
        const before = capture()
        const displaced = occupant(where)
        write(where, playerId)
        if (from) write(from, displaced)
        keepCaptainValid()
        touched()
        const name = nameOf(playerId)
        const message = displaced
            ? from ? `${name} swapped with ${nameOf(displaced)}.` : `${name} replaced ${nameOf(displaced)} at ${labelOf(where)}.`
            : from ? `${name} moved to ${labelOf(where)}.` : `${name} added to ${labelOf(where)}.`
        const fit = fitAt(where, playerId)
        record(before, fit && isOutOfPosition(fit) ? `${message} ${OUT_OF_POSITION_QUIP}` : message)
    }

    const remove = (where: Target) => {
        const playerId = occupant(where)
        if (!playerId) return
        const before = capture()
        write(where, null)
        keepCaptainValid()
        touched()
        record(before, `${nameOf(playerId)} back in the pool.`)
    }

    const swap = (a: Target, b: Target) => {
        const first = occupant(a)
        const second = occupant(b)
        if (first) placeAt(b, first)
        else if (second) placeAt(a, second)
    }

    const toggleCaptain = (playerId: string) => {
        if (locationOf(playerId)?.kind !== 'slot') return
        const before = capture()
        captainId.value = captainId.value === playerId ? null : playerId
        record(before, captainId.value ? `${nameOf(playerId)} is your captain.` : 'Captain removed.')
    }

    const setFormation = (id: string) => {
        const next = findFormation(id)
        if (next.id === formation.value.id) return
        const before = capture()
        const current = lineup.value.filter((entry) => entry.player)
        const result: Record<string, string | null> = {}
        const leftovers: { player: Player; x: number; y: number }[] = []

        current.forEach(({ slot, player }) => {
            if (next.slots.some((candidate) => candidate.id === slot.id)) result[slot.id] = player!.id
            else leftovers.push({ player: player!, x: slot.x, y: slot.y })
        })

        const nearestOpen = (from: { player: Player; x: number; y: number }, level: Fit) =>
            next.slots
                .filter((candidate) => !result[candidate.id] && fitFor(from.player, candidate) === level)
                .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0]

        const returned = (['natural', 'secondary', 'related'] as Fit[])
            .reduce((remaining, level) =>
                remaining.filter((item) => {
                    const open = nearestOpen(item, level)
                    if (!open) return true
                    result[open.id] = item.player.id
                    return false
                }), leftovers)
            .map((item) => item.player)

        formationId.value = next.id
        slots.value = result
        target.value = null
        swapFrom.value = null
        keepCaptainValid()
        suggested.value = false
        notice.value = null
        record(before, `Formation changed to ${next.label}.${returned.length ? ` ${returned.map((player) => player.name).join(', ')} back in the pool.` : ''}`)
    }

    const autoPick = () => {
        const before = capture()
        const result = autoPickLineup(formation.value, players.value)
        const used = new Set(Object.values(result))
        slots.value = result
        bench.value = bench.value.map((id) => (id && used.has(id) ? null : id))
        keepCaptainValid()
        target.value = null
        swapFrom.value = null
        suggested.value = true
        const empty = formation.value.slots.length - used.size
        notice.value = null
        record(before, `Squad picked for you.${empty ? ` ${plural(empty, 'spot')} left open.` : ''}`)
    }

    const reset = () => {
        if (!Object.values(slots.value).some(Boolean) && !bench.value.some(Boolean)) return
        const before = capture()
        slots.value = {}
        bench.value = emptyBench()
        captainId.value = null
        target.value = null
        swapFrom.value = null
        suggested.value = false
        notice.value = null
        record(before, 'Squad cleared.')
    }

    const select = (where: Target | null) => {
        const moving = swapFrom.value ?? target.value
        const playerId = moving && where && !sameTarget(moving, where) ? occupant(moving) : null
        swapFrom.value = null
        if (playerId && where) {
            placeAt(where, playerId)
            target.value = null
            return
        }
        target.value = sameTarget(target.value, where) ? null : where
    }

    const quickPlace = (playerId: string) => {
        const player = roster.value.get(playerId)
        if (!player) return null
        const open = formation.value.slots.filter((slot) => !roster.value.has(slots.value[slot.id] ?? ''))
        const best = FIT_LEVELS.map((level) => open.find((slot) => fitFor(player, slot) === level)).find(Boolean)
        if (best) {
            placeAt({ kind: 'slot', id: best.id }, playerId)
            return { kind: 'slot', id: best.id } as Target
        }
        const benchIndex = bench.value.findIndex((id) => !id)
        if (benchIndex >= 0) {
            placeAt({ kind: 'bench', index: benchIndex }, playerId)
            return { kind: 'bench', index: benchIndex } as Target
        }
        notice.value = 'Your XI and bench are full. Pick a spot to replace someone.'
        return null
    }

    const fitAt = (where: Target, playerId: string) => {
        const player = roster.value.get(playerId)
        const slot = where.kind === 'slot' ? formation.value.slots.find((candidate) => candidate.id === where.id) : undefined
        return player && slot ? fitFor(player, slot) : null
    }

    const slotPosition = (where: Target | null) => (where?.kind === 'slot' ? formation.value.slots.find((slot) => slot.id === where.id)?.position ?? null : null)

    const startSwap = (where: Target) => {
        swapFrom.value = where
        target.value = where
    }

    const candidates = (where: Target | null, sort: CandidateSort = 'fit') => {
        const position = slotPosition(where)
        const rows = players.value.map((player) => {
            const assessment = position ? assessPlayer(player, position) : null
            return { player, assessment, fit: assessment?.fit ?? null, location: locationOf(player.id) }
        })
        return sortCandidates(rows, sort)
    }

    const assessmentAt = (where: Target, playerId: string) => {
        const player = roster.value.get(playerId)
        const position = slotPosition(where)
        return player && position ? assessPlayer(player, position) : null
    }

    const restore = () => {
        if (restored.value || !players.value.length) return
        restored.value = true
        try {
            const saved = restoreLineup(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'), new Set(roster.value.keys()))
            if (!saved) return
            formationId.value = saved.formationId
            slots.value = saved.slots
            bench.value = saved.bench
            captainId.value = saved.captainId
            history.value = []
            if (saved.missing) notice.value = `${plural(saved.missing, 'saved player')} ${saved.missing === 1 ? 'is' : 'are'} no longer in the squad, so ${saved.missing === 1 ? 'that spot is' : 'those spots are'} open again.`
        } catch {
            localStorage.removeItem(STORAGE_KEY)
        }
    }

    let saveTimer: ReturnType<typeof setTimeout> | undefined

    const persist = () => {
        clearTimeout(saveTimer)
        saveTimer = setTimeout(() => {
            const payload = serializeLineup({ formationId: formationId.value, slots: slots.value, bench: bench.value, captainId: captainId.value })
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
            } catch {
                notice.value = 'Your lineup could not be saved on this device.'
            }
        }, 200)
    }

    watch(players, restore, { immediate: true })
    watch([formationId, slots, bench, captainId], () => restored.value && persist(), { deep: true })

    return {
        formationId,
        formation,
        lineup,
        starters,
        filled,
        averageRating,
        analysis,
        strength,
        snapshot,
        bench,
        benchPlayers,
        captainId,
        captain,
        suggested,
        target,
        swapFrom,
        notice,
        occupant,
        locationOf,
        placeAt,
        remove,
        swap,
        toggleCaptain,
        setFormation,
        autoPick,
        reset,
        select,
        startSwap,
        candidates,
        quickPlace,
        fitAt,
        assessmentAt,
        undo,
        canUndo,
        change,
        slotPosition,
        roster
    }
}

export type SquadBuilder = ReturnType<typeof createSquadBuilder>

const KEY: InjectionKey<SquadBuilder> = Symbol('squad-builder')

export const provideSquadBuilder = (players: Ref<Player[]>) => {
    const builder = createSquadBuilder(players)
    provide(KEY, builder)
    return builder
}

export const useSquadBuilder = () => {
    const builder = inject(KEY)
    if (!builder) throw new Error('useSquadBuilder must be used inside FormationView')
    return builder
}
