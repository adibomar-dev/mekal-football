import { beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick, ref } from 'vue'
import { createSquadBuilder } from '@/composables/useSquadBuilder'
import { restoreLineup } from '@/utils/lineupStorage'
import { makePlayer, memoryStorage } from './fixtures.ts'

const players = () => [makePlayer('keeper', 'GK', 72), makePlayer('striker', 'ST', 90), makePlayer('winger', 'LW', 85, ['RW']), makePlayer('mid', 'CM', 78)]

const storage = memoryStorage()

beforeEach(() => {
    storage.clear()
    Object.assign(globalThis, { localStorage: storage })
})

describe('squad builder', () => {
    it('recalculates effective ratings after assignments and swaps', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'slot', id: 'st' }, 'winger')
        builder.placeAt({ kind: 'slot', id: 'lw' }, 'striker')
        assert.equal(builder.lineup.value.find((entry) => entry.slot.id === 'st')?.assessment?.effective, 77)
        builder.swap({ kind: 'slot', id: 'st' }, { kind: 'slot', id: 'lw' })
        const effective = Object.fromEntries(builder.lineup.value.filter((entry) => entry.player).map((entry) => [entry.slot.id, entry.assessment?.effective]))
        assert.deepEqual(effective, { lw: 85, st: 90 })
        assert.equal(builder.analysis.value.averageEffective, 88)
    })

    it('keeps bench players at their base rating', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'bench', index: 0 }, 'keeper')
        assert.equal(builder.snapshot.value.bench[0]?.baseOverall, 72)
        assert.equal(builder.analysis.value.filled, 0)
    })

    it('preserves the captain on swaps and clears them when benched or removed', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'slot', id: 'st' }, 'striker')
        builder.placeAt({ kind: 'slot', id: 'lw' }, 'winger')
        builder.toggleCaptain('striker')
        builder.swap({ kind: 'slot', id: 'st' }, { kind: 'slot', id: 'lw' })
        assert.equal(builder.captainId.value, 'striker')
        builder.placeAt({ kind: 'bench', index: 0 }, 'striker')
        assert.equal(builder.captainId.value, null)
        builder.toggleCaptain('winger')
        builder.remove({ kind: 'slot', id: builder.locationOf('winger')!.kind === 'slot' ? (builder.locationOf('winger') as { id: string }).id : '' })
        assert.equal(builder.captainId.value, null)
    })

    it('only lets starters become captain', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'bench', index: 0 }, 'mid')
        builder.toggleCaptain('mid')
        assert.equal(builder.captainId.value, null)
    })

    it('re-evaluates fit when the formation changes', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'slot', id: 'lcm' }, 'mid')
        builder.setFormation('4-2-3-1')
        const mid = builder.lineup.value.find((entry) => entry.player?.id === 'mid')
        assert.ok(mid, 'midfielder stays in the XI')
        assert.equal(mid.assessment?.effective, Math.round(78 * mid.assessment!.multiplier))
        assert.notEqual(mid.slot.position, 'GK')
    })

    it('picks a full-fit squad automatically without duplicates', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.autoPick()
        const ids = builder.starters.value.map((player) => player.id)
        assert.equal(new Set(ids).size, ids.length)
        assert.equal(builder.lineup.value.find((entry) => entry.slot.id === 'gk')?.player?.id, 'keeper')
        assert.equal(builder.analysis.value.complete, false)
    })

    it('restores a saved squad and recalculates derived ratings', async () => {
        storage.setItem('mekal-xi:v1', JSON.stringify({ formationId: '4-3-3', slots: { st: 'winger', gk: 'keeper', lw: 'ghost' }, bench: ['mid'], captainId: 'winger' }))
        const builder = createSquadBuilder(ref(players()))
        await nextTick()
        assert.equal(builder.formationId.value, '4-3-3')
        assert.equal(builder.captainId.value, 'winger')
        assert.equal(builder.lineup.value.find((entry) => entry.slot.id === 'st')?.assessment?.effective, 77)
        assert.equal(builder.benchPlayers.value[0]?.id, 'mid')
        assert.match(builder.notice.value ?? '', /no longer in the squad/)
    })
})

describe('squad builder interactions', () => {
    it('replaces an occupied spot and returns the replaced player to the pool', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'slot', id: 'st' }, 'striker')
        builder.placeAt({ kind: 'slot', id: 'st' }, 'winger')
        assert.equal(builder.occupant({ kind: 'slot', id: 'st' }), 'winger')
        assert.equal(builder.locationOf('striker'), null)
        assert.match(builder.change.value?.message ?? '', /replaced Arif|replaced striker/i)
    })

    it('moves a player between the bench and the XI without duplicating them', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'bench', index: 2 }, 'mid')
        builder.placeAt({ kind: 'slot', id: 'lcm' }, 'mid')
        assert.equal(builder.bench.value[2], null)
        assert.deepEqual(builder.locationOf('mid'), { kind: 'slot', id: 'lcm' })
        builder.placeAt({ kind: 'slot', id: 'st' }, 'striker')
        builder.placeAt({ kind: 'bench', index: 0 }, 'striker')
        const everywhere = [...builder.snapshot.value.starters.map((starter) => starter.playerId), ...builder.bench.value].filter((id) => id === 'striker')
        assert.equal(everywhere.length, 1)
    })

    it('moves the selected player to the next spot chosen', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'slot', id: 'st' }, 'striker')
        builder.placeAt({ kind: 'slot', id: 'lw' }, 'winger')
        builder.select({ kind: 'slot', id: 'st' })
        builder.select({ kind: 'slot', id: 'lw' })
        assert.equal(builder.occupant({ kind: 'slot', id: 'lw' }), 'striker')
        assert.equal(builder.occupant({ kind: 'slot', id: 'st' }), 'winger')
        assert.equal(builder.target.value, null)
    })

    it('undoes swaps, removals and automatic picks in order', () => {
        const builder = createSquadBuilder(ref(players()))
        builder.placeAt({ kind: 'slot', id: 'st' }, 'striker')
        builder.placeAt({ kind: 'slot', id: 'lw' }, 'winger')
        builder.swap({ kind: 'slot', id: 'st' }, { kind: 'slot', id: 'lw' })
        builder.undo()
        assert.equal(builder.occupant({ kind: 'slot', id: 'st' }), 'striker')
        builder.remove({ kind: 'slot', id: 'lw' })
        builder.undo()
        assert.equal(builder.occupant({ kind: 'slot', id: 'lw' }), 'winger')
        builder.autoPick()
        builder.undo()
        assert.deepEqual(builder.starters.value.map((player) => player.id).sort(), ['striker', 'winger'])
        builder.setFormation('4-4-2')
        builder.undo()
        assert.equal(builder.formationId.value, '4-3-3')
    })

    it('undoes a captain change and leaves nothing to undo after a fresh start', () => {
        const builder = createSquadBuilder(ref(players()))
        assert.equal(builder.canUndo.value, false)
        builder.placeAt({ kind: 'slot', id: 'st' }, 'striker')
        builder.toggleCaptain('striker')
        builder.undo()
        assert.equal(builder.captainId.value, null)
        assert.equal(builder.canUndo.value, true)
    })
})

describe('restoreLineup', () => {
    const known = new Set(['a', 'b', 'c'])

    it('accepts older saves without a captain or full bench', () => {
        const restored = restoreLineup({ formationId: '4-4-2', slots: { st: 'a' }, bench: ['b'] }, known)
        assert.deepEqual(restored, { formationId: '4-4-2', slots: {}, bench: ['b', null, null, null, null, null, null], captainId: null, missing: 0 })
    })

    it('drops unknown players, duplicates, invalid formations and bench captains', () => {
        const restored = restoreLineup({ formationId: 'nope', slots: { st: 'a', lw: 'a', rw: 'zz' }, bench: ['c'], captainId: 'c' }, known)
        assert.equal(restored?.formationId, '4-3-3')
        assert.deepEqual(restored?.slots, { lw: 'a' })
        assert.equal(restored?.captainId, null)
        assert.equal(restored?.missing, 1)
    })

    it('ignores corrupt data', () => {
        assert.equal(restoreLineup('broken', known), null)
        assert.equal(restoreLineup(null, known), null)
    })
})
