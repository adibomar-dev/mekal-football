import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { findFormation } from '@/data/formations'
import { analyseLineup, buildSquadSnapshot, evaluateLineup, lineupStrength } from '@/utils/squadAnalysis'
import { makePlayer } from './fixtures.ts'

const formation = findFormation('4-3-3')
const roster = (players: ReturnType<typeof makePlayer>[]) => new Map(players.map((player) => [player.id, player]))

describe('squad analysis', () => {
    it('handles an empty squad without dividing by zero', () => {
        const entries = evaluateLineup(formation, {}, new Map())
        assert.deepEqual(analyseLineup(entries), { filled: 0, total: 11, complete: false, averageBase: null, averageEffective: null, positionFit: null, outOfPosition: 0 })
        assert.deepEqual(lineupStrength(entries), { attack: null, midfield: null, defence: null, goalkeeping: null })
    })

    it('averages only assigned starters and reports completion separately', () => {
        const players = [makePlayer('st', 'ST', 90), makePlayer('lw', 'LW', 80)]
        const entries = evaluateLineup(formation, { st: 'st', rw: 'lw' }, roster(players))
        const analysis = analyseLineup(entries)
        assert.equal(analysis.filled, 2)
        assert.equal(analysis.complete, false)
        assert.equal(analysis.averageBase, 85)
        assert.equal(analysis.averageEffective, Math.round((90 + 72) / 2))
        assert.equal(analysis.positionFit, Math.round(((1 + 0.9) / 2) * 100))
        assert.equal(analysis.outOfPosition, 1)
    })

    it('scores units from attributes and position fit, leaving empty units unavailable', () => {
        const players = [makePlayer('st', 'ST', 90), makePlayer('cb', 'CB', 70)]
        const strength = lineupStrength(evaluateLineup(formation, { st: 'st', lcb: 'cb' }, roster(players)))
        assert.equal(strength.attack, 90)
        assert.equal(strength.defence, 70)
        assert.equal(strength.midfield, null)
        assert.equal(strength.goalkeeping, null)
    })

    it('builds a snapshot with ratings, traits and a valid captain', () => {
        const players = [makePlayer('st', 'ST', 90, [], ['clinical-finisher']), makePlayer('sub', 'CM', 70)]
        const snapshot = buildSquadSnapshot({ formation, slots: { st: 'st' }, bench: ['sub', null, null, null, null, null, null], captainId: 'sub', roster: roster(players) })
        const striker = snapshot.starters.find((starter) => starter.slotId === 'st')
        assert.equal(snapshot.formationId, '4-3-3')
        assert.deepEqual([striker?.playerId, striker?.baseOverall, striker?.effectiveOverall, striker?.fit, striker?.traits], ['st', 90, 90, 'natural', ['clinical-finisher']])
        assert.equal(snapshot.bench[0]?.baseOverall, 70)
        assert.equal(snapshot.captainId, null)
        assert.equal(snapshot.analysis.filled, 1)
    })
})
