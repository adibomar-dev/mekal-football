import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Formation } from '@/data/formations'
import { findFormation } from '@/data/formations'
import { assessPlayer } from '@/utils/positionFit'
import { autoPickLineup, sortCandidates } from '@/utils/squadSelection'
import { makePlayer } from './fixtures.ts'

const pair: Formation = { id: 'pair', label: 'Pair', slots: [{ id: 'lw', position: 'LW', x: 20, y: 20 }, { id: 'st', position: 'ST', x: 50, y: 15 }] }

describe('automatic squad selection', () => {
    it('optimises the whole squad instead of filling slots greedily', () => {
        const picks = autoPickLineup(pair, [makePlayer('striker', 'ST', 90), makePlayer('winger', 'LW', 70)])
        assert.deepEqual(picks, { st: 'striker', lw: 'winger' })
    })

    it('never uses a player twice and leaves slots open when players run out', () => {
        const formation = findFormation('4-3-3')
        const players = [makePlayer('gk', 'GK', 70), makePlayer('cb', 'CB', 75), makePlayer('st', 'ST', 88)]
        const picks = autoPickLineup(formation, players)
        const ids = Object.values(picks)
        assert.equal(new Set(ids).size, ids.length)
        assert.equal(ids.length, 3)
        assert.equal(picks.gk, 'gk')
        assert.equal(picks.st, 'st')
    })

    it('does not force outfield players into goal', () => {
        const formation = findFormation('4-3-3')
        const picks = autoPickLineup(formation, [makePlayer('cb', 'CB', 80), makePlayer('cm', 'CM', 80)])
        assert.equal(picks.gk, undefined)
    })

    it('leaves a slot open instead of playing someone completely out of position', () => {
        const picks = autoPickLineup({ id: 'back', label: 'Back', slots: [{ id: 'rb', position: 'RB', x: 88, y: 70 }, { id: 'st', position: 'ST', x: 50, y: 15 }] }, [makePlayer('nine', 'ST', 90), makePlayer('ten', 'ST', 85)])
        assert.deepEqual(picks, { st: 'nine' })
    })

    it('prefers registered secondary positions over a slightly higher related fit', () => {
        const picks = autoPickLineup({ id: 'one', label: 'One', slots: [{ id: 'lm', position: 'LM', x: 10, y: 40 }] }, [makePlayer('flex', 'CM', 80, ['LM']), makePlayer('wing', 'LW', 82)])
        assert.deepEqual(picks, { lm: 'flex' })
    })

    it('sorts candidates by fit, effective rating, base rating or name', () => {
        const rows = [makePlayer('a-wing', 'LW', 85), makePlayer('b-mid', 'CAM', 70), makePlayer('c-back', 'CB', 90)].map((player) => ({ player, assessment: assessPlayer(player, 'CAM') }))
        assert.deepEqual(sortCandidates(rows, 'fit').map((row) => row.player.id), ['b-mid', 'a-wing', 'c-back'])
        assert.deepEqual(sortCandidates(rows, 'effective').map((row) => row.player.id), ['a-wing', 'b-mid', 'c-back'])
        assert.deepEqual(sortCandidates(rows, 'base').map((row) => row.player.id), ['c-back', 'a-wing', 'b-mid'])
        assert.deepEqual(sortCandidates(rows, 'name').map((row) => row.player.id), ['a-wing', 'b-mid', 'c-back'])
    })
})
