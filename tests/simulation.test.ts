import { strict as assert } from 'node:assert'
import { describe, test } from 'node:test'
import { findFormation } from '@/data/formations'
import { buildMekalSide, profileAttributes } from '@/simulation/adapters/squadAdapter'
import { SIM_CONFIG } from '@/simulation/config'
import { findOpponent, OPPONENTS, opponentSide } from '@/simulation/opponents/index'
import { LiveMatch } from '@/simulation/live/liveMatch'
import { computeStats } from '@/simulation/live/stats'
import { describe as describeEvent } from '@/match/commentary'
import { presetTactics } from '@/simulation/tactics'
import { computeOverall } from '@/utils/playerRating'
import { evaluateLineup } from '@/utils/squadAnalysis'
import { makePlayer } from './fixtures.ts'

describe('simulation adapters', () => {
    test('generated profiles hit the requested overall', () => {
        OPPONENTS.forEach((opponent) => {
            opponent.players.forEach((player) => assert.ok(Math.abs(computeOverall(player.position, player.attributes) - player.overall) <= 1, `${opponent.id} ${player.name}`))
            assert.equal(opponent.players.length, 18)
        })
        assert.equal(computeOverall('GK', profileAttributes('GK', 60)), 60)
    })

    test('sides carry formation ids and full slot coordinates', () => {
        const side = opponentSide(findOpponent('world'))
        assert.equal(side.formation, '4-2-3-1')
        side.starters.forEach((starter) => assert.ok(starter.slotY >= 0 && starter.slotY <= 100))
    })

    test('empty slots become labelled guests', () => {
        const formation = findFormation('4-3-3')
        const players = ['GK', 'CB', 'CB', 'CM', 'CM', 'ST'].map((position, index) => makePlayer(`p${index}`, position as never, 75))
        const slots = Object.fromEntries(formation.slots.slice(0, 6).map((slot, index) => [slot.id, `p${index}`]))
        const entries = evaluateLineup(formation, slots, new Map(players.map((player) => [player.id, player])))
        const side = buildMekalSide({ formation, entries, bench: [], captainId: null })
        const guests = side.starters.filter((player) => player.guest)
        assert.equal(side.starters.length, 11)
        assert.equal(guests.length, 5)
        guests.forEach((guest) => {
            assert.match(guest.name, /^Guest /)
            assert.equal(computeOverall(guest.position, guest.attributes), SIM_CONFIG.guestOverall)
        })
    })
})

describe('live match', () => {
    const home = opponentSide(findOpponent('asian-all-stars'))
    const away = opponentSide(findOpponent('malaysian-league'))
    const play = () => {
        const match = new LiveMatch({ home, away, seed: 7, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: ['home'], matchLengthSeconds: 1200 })
        const events = []
        let snapshot = match.snapshot()
        while (!match.isFinished) {
            const chunk = match.advance(match.time + 120)
            events.push(...chunk.events)
            snapshot = chunk.snapshot
            if (match.isAtHalfTime) match.resumeSecondHalf()
        }
        return { match, events, snapshot }
    }
    const first = play()

    test('the same seed replays the same match', () => {
        const second = play()
        assert.deepEqual(second.events, first.events)
        assert.deepEqual(second.snapshot.score, first.snapshot.score)
    })

    test('events are unique, ordered and agree with the score', () => {
        const ids = new Set(first.events.map((event) => event.id))
        assert.equal(ids.size, first.events.length)
        first.events.forEach((event, index) => assert.ok(index === 0 || event.t >= first.events[index - 1]!.t))
        const stats = computeStats(first.events, first.snapshot, first.match.roster)
        assert.equal(stats.teams.home.goals, first.snapshot.score.home)
        assert.equal(stats.teams.away.goals, first.snapshot.score.away)
        assert.ok(stats.teams.home.passesCompleted <= stats.teams.home.passes)
        assert.ok(stats.teams.home.shotsOnTarget <= stats.teams.home.shots)
        assert.equal(stats.teams.home.possession + stats.teams.away.possession, 100)
        assert.equal(first.events.at(-1)?.type, 'full_time')
    })

    test('substitutions respect the rules and the player leaves for good', () => {
        const match = new LiveMatch({ home, away, seed: 3, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: ['home'], matchLengthSeconds: 1200 })
        const out = match.roster.find((entry) => entry.side === 'home' && entry.starter && !entry.goalkeeper)!
        const incoming = match.roster.find((entry) => entry.side === 'home' && !entry.starter)!
        match.advance(200)
        assert.equal(match.command({ kind: 'substitute', side: 'home', outId: out.id, inId: incoming.id }).ok, true)
        assert.equal(match.command({ kind: 'substitute', side: 'home', outId: out.id, inId: incoming.id }).ok, false)
        const events = []
        while (!match.isFinished) {
            events.push(...match.advance(match.time + 120).events)
            if (match.isAtHalfTime) match.resumeSecondHalf()
        }
        const sub = events.find((event) => event.type === 'substitution' && event.secondaryId === out.id)
        assert.ok(sub)
        assert.ok(!events.some((event) => event.t > sub!.t && event.playerId === out.id && event.type !== 'substitution'))
    })

    test('commentary describes key events with names', () => {
        const names = new Map(first.match.roster.map((entry) => [entry.id, entry.name]))
        const context = { name: (id: string | null) => names.get(id ?? '') ?? 'Unknown', team: (side: 'home' | 'away' | null) => (side === 'home' ? 'Home' : 'Away') }
        first.events.filter((event) => ['goal', 'save', 'full_time'].includes(event.type)).forEach((event) => {
            const text = describeEvent(event, context, true)
            assert.ok(text && !text.includes('undefined'), text ?? '')
        })
    })
})
