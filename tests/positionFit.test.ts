import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { assessPlayer, effectiveOverall, positionFit } from '@/utils/positionFit'
import { makePlayer } from './fixtures.ts'

describe('positionFit', () => {
    it('treats the primary and registered secondary positions as full fit', () => {
        assert.equal(positionFit('ST', 'ST'), 'natural')
        assert.equal(positionFit('LW', 'CAM', ['CAM']), 'secondary')
        assert.equal(assessPlayer(makePlayer('iman', 'LW', 85, ['LM']), 'LM').effective, 85)
    })

    it('grades related, adaptable, unfamiliar and out-of-position roles', () => {
        assert.equal(positionFit('LW', 'LM'), 'related')
        assert.equal(positionFit('RB', 'RWB'), 'related')
        assert.equal(positionFit('CM', 'CDM'), 'related')
        assert.equal(positionFit('ST', 'CF'), 'related')
        assert.equal(positionFit('LW', 'CAM'), 'adaptable')
        assert.equal(positionFit('CB', 'CDM'), 'adaptable')
        assert.equal(positionFit('LB', 'RB'), 'unfamiliar')
        assert.equal(positionFit('ST', 'CB'), 'out')
        assert.equal(positionFit('LW', 'RM'), 'unfamiliar')
    })

    it('allows asymmetric relationships', () => {
        assert.equal(positionFit('CAM', 'ST'), 'adaptable')
        assert.equal(positionFit('ST', 'CAM'), 'adaptable')
        assert.equal(positionFit('CB', 'LB'), 'adaptable')
        assert.equal(positionFit('LB', 'CB'), 'adaptable')
        assert.equal(positionFit('LWB', 'LW'), 'adaptable')
        assert.equal(positionFit('LW', 'LWB'), 'unfamiliar')
        assert.equal(positionFit('LWB', 'RW'), 'out')
    })

    it('marks goalkeeper and outfield swaps as incompatible unless registered', () => {
        assert.equal(positionFit('GK', 'ST'), 'incompatible')
        assert.equal(positionFit('CB', 'GK'), 'incompatible')
        assert.equal(positionFit('CB', 'GK', ['GK']), 'secondary')
    })

    it('applies the configured multipliers to an 85-rated player', () => {
        assert.deepEqual(['natural', 'related', 'adaptable', 'unfamiliar', 'out', 'incompatible'].map((fit) => effectiveOverall(85, fit as Parameters<typeof effectiveOverall>[1])), [85, 81, 77, 68, 55, 38])
    })

    it('never mutates the base rating and reports the difference', () => {
        const player = makePlayer('iman', 'LW', 85)
        const assessment = assessPlayer(player, 'CAM')
        assert.equal(player.overall, 85)
        assert.deepEqual({ base: assessment.base, effective: assessment.effective, delta: assessment.delta, multiplier: assessment.multiplier }, { base: 85, effective: 77, delta: -8, multiplier: 0.9 })
    })

    it('clamps effective ratings to the supported range', () => {
        assert.equal(effectiveOverall(1, 'incompatible'), 1)
        assert.equal(effectiveOverall(99, 'natural'), 99)
    })
})
