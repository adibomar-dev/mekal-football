import { strict as assert } from 'node:assert'
import { describe, test } from 'node:test'
import { FORMATIONS, findFormation } from '@/data/formations'
import { currentAssignment, describePlan, isCompletePlan, proposeAssignment, sameAssignment, suitabilityWarnings, swapSlots, type LineupPlayer } from '@/match/formationPlan'
import { LiveMatch } from '@/simulation/live/liveMatch'
import { findOpponent, opponentSide } from '@/simulation/opponents/index'
import { presetTactics } from '@/simulation/tactics'
import type { Position } from '@/types/player'

// A plain 4-3-3 eleven, each player standing in his 4-3-3 slot.
const make = (id: string, position: Position, secondary: Position[] = []): LineupPlayer => {
    const slot = findFormation('4-3-3').slots.find((item) => item.id === id)!
    return {
        id: `home:${id}`,
        name: id.toUpperCase(),
        number: 1,
        position,
        secondaryPositions: secondary,
        attributes: { pac: 70, sho: 70, pas: 70, dri: 70, def: 70, phy: 70 },
        goalkeeper: position === 'GK',
        current: { position: slot.position, x: slot.x, y: slot.y }
    }
}

const eleven = (): LineupPlayer[] => findFormation('4-3-3').slots.map((slot) => make(slot.id, slot.position, slot.position === 'CM' ? ['CAM', 'CDM'] : []))

describe('in-match formation planning', () => {
    test('every formation gets all eleven players exactly once, with the keeper in goal', () => {
        const players = eleven()
        for (const formation of FORMATIONS) {
            const assignment = proposeAssignment(formation, players)
            assert.ok(isCompletePlan(formation, assignment, players), formation.id)
            const keeperSlot = formation.slots.find((slot) => slot.position === 'GK')!
            assert.equal(assignment[keeperSlot.id], 'home:gk', formation.id)
        }
    })

    test('an outfield player is never put in goal, nor the keeper outfield', () => {
        const players = eleven()
        for (const formation of FORMATIONS) {
            describePlan(formation, proposeAssignment(formation, players), players).forEach((item) => {
                assert.equal(item.player.goalkeeper, item.slot.position === 'GK', `${formation.id} ${item.slot.id}`)
            })
        }
    })

    test('the current formation previews exactly as the players stand now', () => {
        const players = eleven()
        const formation = findFormation('4-3-3')
        const assignment = currentAssignment(formation, players)
        formation.slots.forEach((slot) => assert.equal(assignment[slot.id], `home:${slot.id}`))
        assert.equal(describePlan(formation, assignment, players).filter((item) => item.from).length, 0)
    })

    test('assignment follows position fit, not list order', () => {
        const players = eleven().reverse()
        const plan = describePlan(findFormation('4-4-2'), proposeAssignment(findFormation('4-4-2'), players), players)
        const strikers = plan.filter((item) => item.slot.position === 'ST').map((item) => item.player.id)
        assert.ok(strikers.includes('home:st'), 'the natural striker keeps a striker slot')
        const backs = plan.filter((item) => ['LB', 'RB', 'CB'].includes(item.slot.position)).map((item) => item.player.position)
        assert.deepEqual([...backs].sort(), ['CB', 'CB', 'LB', 'RB'])
    })

    test('changes and suitability warnings come from the plan', () => {
        const players = eleven()
        const formation = findFormation('4-2-3-1')
        const plan = describePlan(formation, proposeAssignment(formation, players), players)
        assert.ok(plan.some((item) => item.from === 'CM' && item.slot.position === 'CAM'), 'a central midfielder with CAM as secondary moves up')
        suitabilityWarnings(plan).forEach((item) => assert.ok(item.effective <= item.base))
    })

    test('manual swaps keep every player once and do not touch the original plan', () => {
        const players = eleven()
        const formation = findFormation('4-3-3')
        const original = currentAssignment(formation, players)
        const frozen = { ...original }
        const swapped = swapSlots(original, 'lw', 'rw')
        assert.equal(swapped.lw, 'home:rw')
        assert.equal(swapped.rw, 'home:lw')
        assert.ok(isCompletePlan(formation, swapped, players))
        assert.deepEqual(original, frozen, 'drafts never mutate the active arrangement')
        assert.ok(!sameAssignment(original, swapped))
        assert.ok(sameAssignment(original, swapSlots(swapped, 'lw', 'rw')), 'swapping back restores it')
    })

    test('works after substitutions brought on players with no recorded spot', () => {
        const players = eleven().map((player) => (player.id === 'home:st' ? { ...player, current: null } : player))
        const formation = findFormation('4-3-3')
        assert.ok(isCompletePlan(formation, currentAssignment(formation, players), players))
    })
})

describe('applying a planned formation in a live match', () => {
    test('the plan is accepted, every player gets his new slot, and nobody teleports', () => {
        const home = opponentSide(findOpponent('asian-all-stars'))
        const away = opponentSide(findOpponent('malaysian-league'))
        const match = new LiveMatch({ home, away, seed: 11, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: ['home'], matchLengthSeconds: 1200 })
        match.advance(150)
        const before = match.snapshot()
        const lineup: LineupPlayer[] = match.roster.filter((entry) => entry.side === 'home' && before.players.find((player) => player.id === entry.id)?.onPitch).map((entry) => {
            const state = before.players.find((player) => player.id === entry.id)!
            return { ...entry, current: state.slot && state.slotX !== null && state.slotY !== null ? { position: state.slot, x: state.slotX, y: state.slotY } : null }
        })
        assert.equal(lineup.length, 11)
        const target = FORMATIONS.find((formation) => formation.id !== before.formation.home)!
        const plan = describePlan(target, proposeAssignment(target, lineup), lineup)
        const slots = Object.fromEntries(plan.map((item) => [item.player.id, { position: item.slot.position, x: item.slot.x, y: item.slot.y }]))
        assert.equal(match.command({ kind: 'formation', side: 'home', formation: target.id, slots }).ok, true)

        const after = match.snapshot()
        assert.equal(after.formation.home, target.id)
        plan.forEach((item) => {
            const state = after.players.find((player) => player.id === item.player.id)!
            assert.deepEqual([state.slot, state.slotX, state.slotY], [item.slot.position, item.slot.x, item.slot.y])
        })

        // Players walk to the new shape: no continuous frame jumps faster than a sprint.
        const frames = match.advance(match.time + 20).frames
        const homeIndexes = match.roster.flatMap((entry, index) => (entry.side === 'home' ? [index] : []))
        let fastest = 0
        for (let index = 1; index < frames.length; index += 1) {
            const previous = frames[index - 1]!
            const frame = frames[index]!
            if (frame.cut === 'all') continue
            const dt = frame.t - previous.t
            homeIndexes.forEach((player) => {
                if (previous.positions[player * 2]! < 0 || frame.positions[player * 2]! < 0) return
                const moved = Math.hypot(frame.positions[player * 2]! - previous.positions[player * 2]!, frame.positions[player * 2 + 1]! - previous.positions[player * 2 + 1]!)
                fastest = Math.max(fastest, moved / dt)
            })
        }
        assert.ok(fastest < 12, `fastest player speed ${fastest.toFixed(1)} m/s`)
    })
})
