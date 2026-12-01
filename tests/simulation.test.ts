import { strict as assert } from 'node:assert'
import { describe, test } from 'node:test'
import { FORMATIONS, findFormation } from '@/data/formations'
import { buildEngineTeam, toEngineAttributes } from '@/simulation/adapters/engineAdapter'
import { buildMekalSide, profileAttributes } from '@/simulation/adapters/squadAdapter'
import { engineFormation, seededRandom, SIM_CONFIG } from '@/simulation/config'
import { MekalEngine } from '@/simulation/engines/mekalEngine'
import { findOpponent, OPPONENTS, opponentSide } from '@/simulation/opponents/index'
import { LiveMatch } from '@/simulation/live/liveMatch'
import { computeStats } from '@/simulation/live/stats'
import { describe as describeEvent } from '@/match/commentary'
import { presetTactics } from '@/simulation/tactics'
import { computeOverall } from '@/utils/playerRating'
import { evaluateLineup } from '@/utils/squadAnalysis'
import { makePlayer } from './fixtures.ts'

describe('simulation adapters', () => {
    test('every formation maps to an engine shape of ten outfield players', () => {
        FORMATIONS.forEach((formation) => {
            const shape = engineFormation(formation)
            assert.equal(shape.split('-').reduce((sum, value) => sum + Number(value), 0), 10, formation.id)
        })
        assert.equal(engineFormation(findFormation('4-3-3-holding')), '4-1-2-3')
        assert.equal(engineFormation(findFormation('4-2-3-1')), '4-2-3-1')
    })

    test('generated profiles hit the requested overall', () => {
        OPPONENTS.forEach((opponent) => {
            opponent.players.forEach((player) => assert.ok(Math.abs(computeOverall(player.position, player.attributes) - player.overall) <= 1, `${opponent.id} ${player.name}`))
            assert.equal(opponent.players.length, 18)
        })
        assert.equal(computeOverall('GK', profileAttributes('GK', 60)), 60)
    })

    test('position fit lowers engine attributes and goalkeepers use their own stats', () => {
        const attributes = { pac: 80, sho: 80, pas: 80, dri: 80, def: 80, phy: 80 }
        const natural = toEngineAttributes({ attributes, position: 'ST', fitMultiplier: 1 })
        const out = toEngineAttributes({ attributes, position: 'ST', fitMultiplier: 0.7 })
        assert.ok(out.finishing < natural.finishing)
        const keeper = toEngineAttributes({ attributes: { pac: 90, sho: 50, pas: 50, dri: 90, def: 50, phy: 50 }, position: 'GK', fitMultiplier: 1 })
        assert.ok(keeper.reflexes > keeper.handling)
        assert.ok(keeper.finishing <= 3)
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

describe('playstyle hooks', () => {
    const setup = () => {
        const home = opponentSide(findOpponent('malaysian-league'))
        const away = opponentSide(findOpponent('malaysian-league'))
        const styles = new Set<string>()
        const engine = new MekalEngine(buildEngineTeam(home, true).team, buildEngineTeam(away, false).team, { random: seededRandom(1) }, () => [...styles], () => 'player')
        engine.start()
        return { engine, styles }
    }

    test('finishing playstyles raise shot quality only in their situation', () => {
        const { engine, styles } = setup()
        const striker = engine.state.players.find((player) => player.side === 'home' && player.role.toString().includes('ST')) ?? engine.state.players[10]!
        const base = engine.shotQuality(striker, 10, 'central_combination')
        styles.add('clinical-finisher')
        assert.ok(engine.shotQuality(striker, 10, 'central_combination') > base)
        assert.equal(engine.shotQuality(striker, 30, 'long_shot'), (styles.clear(), engine.shotQuality(striker, 30, 'long_shot')))
        assert.ok(engine.activations.some((activation) => activation.playstyle === 'clinical-finisher' && activation.hook === 'shot'))
    })

    test('interception playstyles raise the interception chance', () => {
        const { engine, styles } = setup()
        const defender = engine.state.players[2]!
        const action = { type: 'pass' as const, from: engine.state.players[13]!, teamSide: 'away' as const, quality: 0.8 }
        const base = engine.interceptionChance(defender, action)
        styles.add('interceptor')
        assert.ok(engine.interceptionChance(defender, action) > base)
    })

    test('engine playstyle slows stamina loss', () => {
        const { engine, styles } = setup()
        const runner = engine.state.players[6]!
        runner.currentIntent = { ...runner.currentIntent, type: 'press' }
        runner.stamina = 90
        engine.updateStamina(runner)
        const normalLoss = 90 - runner.stamina
        styles.add('engine')
        runner.stamina = 90
        engine.updateStamina(runner)
        assert.ok(90 - runner.stamina < normalLoss)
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
        let events = []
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
