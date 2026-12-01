import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { getBuildConfig } from '@/config/playerBuild'
import { PLAYSTYLES } from '@/constants/playstyles'
import type { Attributes } from '@/types/player'
import { computeOverall, statLabels } from '@/utils/playerRating'
import { attributeCost, buildSpend, changeCost, eligiblePlaystyles, maxAffordableValue, playstyleBlock, playstyleCost, playstylesBrokenBy, startingAttributes, stepCost, validateRegistration } from '@/utils/playerBuild'

const config = getBuildConfig(1)
const attrs = (overrides: Partial<Attributes> = {}): Attributes => ({ ...startingAttributes(config), ...overrides })

const validInput = (overrides: Record<string, unknown> = {}) => ({
    fullName: 'Muhammad Arif',
    displayName: 'Arif',
    stateOfOrigin: 'selangor',
    position: 'ST',
    secondaryPositions: ['CF'],
    preferredFoot: 'right',
    shirtNumber: 9,
    attributes: attrs({ sho: 85, pac: 80, dri: 75 }),
    playstyles: ['clinical-finisher'],
    ...overrides
})

describe('attribute pricing', () => {
    it('charges the progressive marginal cost per increment', () => {
        assert.deepEqual([40, 69, 70, 79, 80, 89, 90, 98].map((value) => stepCost(value, config)), [1, 1, 2, 2, 3, 3, 5, 5])
        assert.equal(stepCost(99, config), Number.POSITIVE_INFINITY)
    })

    it('matches the expected cumulative costs', () => {
        assert.deepEqual([40, 60, 70, 75, 80, 85, 90, 95, 99].map((value) => attributeCost(value, config)), [0, 20, 30, 40, 50, 65, 80, 105, 125])
    })

    it('spends exactly 500 PP on four maxed attributes', () => {
        assert.equal(buildSpend({ attributes: attrs({ pac: 99, sho: 99, pas: 99, dri: 99 }), playstyles: [] }, config).total, 500)
    })

    it('refunds the exact difference when reducing an attribute', () => {
        assert.equal(changeCost(92, 78, config), attributeCost(78, config) - attributeCost(92, config))
        assert.equal(changeCost(92, 78, config), -44)
        assert.equal(changeCost(78, 92, config), 44)
    })

    it('rejects values outside 40 to 99 or non-integers', () => {
        assert.throws(() => attributeCost(39, config))
        assert.throws(() => attributeCost(100, config))
        assert.throws(() => attributeCost(70.5, config))
    })

    it('caps a slider at the most the remaining budget can afford', () => {
        const build = { position: 'ST' as const, attributes: attrs({ pac: 99, sho: 99, pas: 99 }), playstyles: [] }
        assert.equal(buildSpend(build, config).remaining, 125)
        assert.equal(maxAffordableValue(build, 'dri', config), 99)
        assert.equal(maxAffordableValue({ ...build, playstyles: ['clinical-finisher'] }, 'dri', config), 85)
    })
})

describe('playstyle economy', () => {
    it('prices every playstyle in a configured tier and refunds the full cost', () => {
        PLAYSTYLES.forEach((playstyle) => assert.ok([25, 40, 60].includes(playstyleCost(playstyle.id, config)), playstyle.id))
        const withStyle = buildSpend({ attributes: attrs(), playstyles: ['playmaker', 'trivela'] }, config)
        const without = buildSpend({ attributes: attrs(), playstyles: ['trivela'] }, config)
        assert.equal(withStyle.remaining - without.remaining, -60)
    })

    it('enforces requirements, eligibility, duplicates, limits and points', () => {
        const outfield = { position: 'ST' as const, attributes: attrs({ sho: 84 }), playstyles: [] as string[] }
        assert.equal(playstyleBlock('clinical-finisher', outfield, config), 'requirement')
        assert.equal(playstyleBlock('clinical-finisher', { ...outfield, attributes: attrs({ sho: 85 }) }, config), null)
        assert.equal(playstyleBlock('safe-hands', outfield, config), 'type')
        assert.equal(playstyleBlock('fox-in-the-box', { ...outfield, playstyles: ['fox-in-the-box'] }, config), 'owned')
        const six = ['penalty-taker', 'free-kick-specialist', 'acrobatic-finisher', 'fox-in-the-box', 'long-shot-specialist', 'clinical-finisher']
        assert.equal(playstyleBlock('trivela', { ...outfield, attributes: attrs({ sho: 85, dri: 75, pas: 70 }), playstyles: six }, config), 'limit')
        assert.equal(playstyleBlock('playmaker', { position: 'CM', attributes: attrs({ pas: 99, pac: 99, sho: 99, dri: 99 }), playstyles: [] }, config), 'points')
    })

    it('reports playstyles that an attribute reduction would break', () => {
        assert.deepEqual(playstylesBrokenBy(['clinical-finisher', 'fox-in-the-box'], attrs({ sho: 80 })), ['clinical-finisher'])
    })
})

describe('goalkeepers', () => {
    it('get the same budget and starting values, with goalkeeper labels', () => {
        const result = validateRegistration(validInput({ position: 'GK', secondaryPositions: [], attributes: attrs({ pac: 85, dri: 85, sho: 80 }), playstyles: ['quick-reflexes', 'safe-hands'] }), 1)
        assert.equal(result.ok, true)
        if (!result.ok) return
        assert.equal(result.value.pointsBudget, 500)
        assert.equal(result.value.playerType, 'goalkeeper')
        assert.deepEqual(Object.values(statLabels('GK')), ['DIV', 'HAN', 'KIC', 'REF', 'SPD', 'POS'])
        assert.equal(result.value.overall, computeOverall('GK', result.value.attributes))
    })

    it('only offer goalkeeper playstyles and reject outfield ones', () => {
        assert.deepEqual(eligiblePlaystyles('goalkeeper').map((playstyle) => playstyle.id).sort(), ['penalty-stopper', 'quick-reflexes', 'safe-hands', 'sweeper-keeper'])
        const result = validateRegistration(validInput({ position: 'GK', secondaryPositions: [], attributes: attrs({ sho: 90 }), playstyles: ['clinical-finisher'] }), 1)
        assert.equal(result.ok, false)
    })

    it('cannot combine goalkeeper with outfield positions', () => {
        assert.equal(validateRegistration(validInput({ position: 'GK', secondaryPositions: ['CB'], playstyles: [] }), 1).ok, false)
        assert.equal(validateRegistration(validInput({ secondaryPositions: ['GK'] }), 1).ok, false)
    })
})

describe('registration validation', () => {
    it('accepts a valid build and recalculates server-owned values', () => {
        const result = validateRegistration({ ...validInput(), overall: 99, pointsRemaining: 500, isPublished: true }, 1)
        assert.equal(result.ok, true)
        if (!result.ok) return
        const spend = buildSpend({ attributes: result.value.attributes, playstyles: result.value.playstyles }, config)
        assert.equal(result.value.overall, computeOverall('ST', result.value.attributes))
        assert.equal(result.value.pointsRemaining, spend.remaining)
        assert.ok(!('isPublished' in result.value))
    })

    it('rejects builds over budget, invalid attributes, duplicates and unknown playstyles', () => {
        const over = validateRegistration(validInput({ attributes: attrs({ pac: 99, sho: 99, pas: 99, dri: 99, def: 41 }), playstyles: [] }), 1)
        assert.equal(over.ok, false)
        assert.equal(validateRegistration(validInput({ attributes: attrs({ sho: 100 }) }), 1).ok, false)
        assert.equal(validateRegistration(validInput({ attributes: { ...attrs(), sho: '85' } }), 1).ok, false)
        assert.equal(validateRegistration(validInput({ playstyles: ['clinical-finisher', 'clinical-finisher'] }), 1).ok, false)
        assert.equal(validateRegistration(validInput({ playstyles: ['invented-style'] }), 1).ok, false)
        assert.equal(validateRegistration(validInput({ attributes: attrs({ sho: 80 }) }), 1).ok, false)
        assert.equal(validateRegistration(validInput({ secondaryPositions: ['CF', 'LW', 'RW'] }), 1).ok, false)
    })

    it('strips markup and control characters from text', () => {
        const result = validateRegistration(validInput({ displayName: '  <b>Arif</b>\u0007 ' }), 1)
        assert.equal(result.ok && result.value.displayName, 'bArif/b')
    })
})
