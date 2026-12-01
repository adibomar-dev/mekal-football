import { beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createSquadBuilder, type Target } from '@/composables/useSquadBuilder'
import { availabilityCounts, availabilityOf, filterPool, groupCounts, matchesSearch } from '@/utils/squadSelection'
import { makePlayer, memoryStorage } from './fixtures.ts'

const squad = () => [
    makePlayer('keeper', 'GK', 72),
    makePlayer('back', 'CB', 70),
    makePlayer('mid', 'CM', 78),
    makePlayer('winger', 'LW', 85, ['RW']),
    makePlayer('striker', 'ST', 90),
    makePlayer('spare', 'ST', 65),
    makePlayer('reserve', 'CB', 60)
]

const storage = memoryStorage()
const slot = (id: string): Target => ({ kind: 'slot', id })
const bench = (index: number): Target => ({ kind: 'bench', index })
const ids = (rows: { player: { id: string } }[]) => rows.map(({ player }) => player.id).sort()

beforeEach(() => {
    storage.clear()
    Object.assign(globalThis, { localStorage: storage })
})

const setup = () => {
    const builder = createSquadBuilder(ref(squad()))
    builder.placeAt(slot('gk'), 'keeper')
    builder.placeAt(slot('st'), 'striker')
    builder.placeAt(slot('lw'), 'winger')
    builder.placeAt(bench(0), 'mid')
    return builder
}

describe('player pool availability', () => {
    it('splits the pool into available, starting XI and bench from the assignment state', () => {
        const builder = setup()
        const rows = builder.candidates(null)
        assert.deepEqual(availabilityCounts(rows), { available: 3, starting: 3, bench: 1, all: 7 })
        assert.deepEqual(ids(filterPool(rows, { availability: 'available', group: 'ALL', query: '' })), ['back', 'reserve', 'spare'])
        assert.deepEqual(ids(filterPool(rows, { availability: 'starting', group: 'ALL', query: '' })), ['keeper', 'striker', 'winger'])
        assert.deepEqual(ids(filterPool(rows, { availability: 'bench', group: 'ALL', query: '' })), ['mid'])
        assert.equal(filterPool(rows, { availability: 'all', group: 'ALL', query: '' }).length, 7)
        assert.equal(availabilityOf(null), 'available')
    })

    it('applies search and position filters inside the selected tab and counts positions per tab', () => {
        const rows = setup().candidates(null)
        assert.deepEqual(ids(filterPool(rows, { availability: 'available', group: 'DEF', query: '' })), ['back', 'reserve'])
        assert.deepEqual(ids(filterPool(rows, { availability: 'starting', group: 'ALL', query: 'st' })), ['striker'])
        assert.deepEqual(groupCounts(rows, 'available', ''), { ALL: 3, FWD: 1, MID: 0, DEF: 2, GK: 0 })
        assert.deepEqual(groupCounts(rows, 'starting', ''), { ALL: 3, FWD: 2, MID: 0, DEF: 0, GK: 1 })
        assert.equal(groupCounts(rows, 'all', 'zzz').ALL, 0)
        assert.ok(matchesSearch(makePlayer('w', 'LW', 80, ['RW']), 'rw'))
    })

    it('updates availability immediately after replacements, moves and removals', () => {
        const builder = setup()
        const counts = () => availabilityCounts(builder.candidates(null))
        builder.placeAt(slot('st'), 'spare')
        assert.equal(builder.locationOf('striker'), null)
        assert.deepEqual(counts(), { available: 3, starting: 3, bench: 1, all: 7 })
        builder.placeAt(bench(1), 'back')
        assert.deepEqual(counts(), { available: 2, starting: 3, bench: 2, all: 7 })
        builder.remove(slot('lw'))
        assert.deepEqual(counts(), { available: 3, starting: 2, bench: 2, all: 7 })
    })

    it('swaps occupied squad positions without duplicating players', () => {
        const builder = setup()
        builder.placeAt(slot('st'), 'mid')
        assert.equal(builder.occupant(slot('st')), 'mid')
        assert.equal(builder.occupant(bench(0)), 'striker')
        builder.placeAt(bench(1), 'back')
        builder.placeAt(bench(0), 'back')
        assert.equal(builder.occupant(bench(0)), 'back')
        assert.equal(builder.occupant(bench(1)), 'striker')
        const assigned = [...Object.values(builder.snapshot.value.starters.map((starter) => starter.playerId)), ...builder.bench.value].filter(Boolean)
        assert.equal(new Set(assigned).size, assigned.length)
    })

    it('reflects formation changes in the available pool', () => {
        const builder = setup()
        builder.setFormation('5-3-2')
        const available = ids(filterPool(builder.candidates(null), { availability: 'available', group: 'ALL', query: '' }))
        assert.ok(builder.locationOf('winger') === null ? available.includes('winger') : !available.includes('winger'))
        assert.equal(availabilityCounts(builder.candidates(null)).all, 7)
    })

    it('undoes assignments, removals, replacements and swaps including the captain', () => {
        const builder = setup()
        builder.toggleCaptain('striker')
        const before = JSON.stringify({ slots: builder.snapshot.value.starters, bench: builder.bench.value, captain: builder.captainId.value })
        builder.placeAt(slot('st'), 'spare')
        assert.equal(builder.captainId.value, null)
        builder.undo()
        assert.equal(builder.captainId.value, 'striker')
        builder.remove(slot('st'))
        builder.undo()
        builder.placeAt(slot('lw'), 'mid')
        builder.undo()
        builder.placeAt(slot('cm'), 'back')
        builder.undo()
        assert.equal(JSON.stringify({ slots: builder.snapshot.value.starters, bench: builder.bench.value, captain: builder.captainId.value }), before)
    })
})
