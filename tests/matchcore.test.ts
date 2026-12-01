import { strict as assert } from 'node:assert'
import { describe, test } from 'node:test'
import { FrameStore } from '@/match/stage'
import { createMatch, type CorePlayerSetup } from '@/matchcore/engine'
import { runScenario, SCENARIOS } from '@/matchcore/scenarios'
import { oddsMultiply } from '@/matchcore/utils/probability'

const scenario = (id: string) => SCENARIOS.find((item) => item.id === id)!

const restartAfter = (id: string) => {
    let restart = null as null | { kind: string; side: string; spot: { x: number; y: number } }
    runScenario(scenario(id), ({ state }) => {
        if (!restart && state.restart) restart = { ...state.restart, spot: { ...state.restart.spot } }
    })
    return restart!
}

describe('matchcore', () => {
    test('a miss at either end gives the defending keeper a goal kick at that end', () => {
        assert.deepEqual(restartAfter('miss-right'), { kind: 'goal_kick', side: 'away', spot: { x: 99.5, y: 34 }, takerId: 'away:gk' })
        assert.deepEqual(restartAfter('miss-left'), { kind: 'goal_kick', side: 'home', spot: { x: 5.5, y: 34 }, takerId: 'home:gk' })
    })

    test('the same seed replays the same small-sided game', () => {
        const run = () => {
            const log: string[] = []
            const engine = runScenario(scenario('small-sided'), ({ events }) => events.forEach((event) => log.push(`${event.t}|${event.type}|${event.playerId}`)))
            return { log, positions: engine.state.players.map((player) => [player.pos.x, player.pos.y]) }
        }
        assert.deepEqual(run(), run())
    })

    test('a faster player wins a sprint, and nobody exceeds top speed', () => {
        const arrival = new Map<string, number>()
        runScenario(scenario('sprint'), ({ t, state }) => {
            state.players.forEach((player) => {
                assert.ok(Math.hypot(player.vel.x, player.vel.y) <= player.caps.topSpeed + 1e-6)
                if (!arrival.has(player.id) && player.pos.x >= 80) arrival.set(player.id, t)
            })
        })
        assert.ok(arrival.get('home:fast')! < arrival.get('away:slow')! - 1)
    })

    test('a goal only counts once the ball has crossed the line, and the restart comes later', () => {
        let goalAt = -1
        let kickoffPrepAt = -1
        const engine = runScenario({ ...scenario('shot'), duration: 30 }, ({ t, events, state }) => {
            if (events.some((event) => event.type === 'goal')) {
                goalAt = t
                assert.ok(state.ball.pos.x >= 105)
                assert.equal(state.lifecycle, 'goal')
            }
            if (kickoffPrepAt < 0 && state.lifecycle === 'kickoff_prep') kickoffPrepAt = t
        })
        if (goalAt >= 0) assert.ok(kickoffPrepAt - goalAt >= engine.config.rules.goalCelebration - 0.1)
    })

    test('control is only gained by players within reach of the ball', () => {
        const players: CorePlayerSetup[] = ['home', 'away'].map((side, index) => ({
            id: `${side}:p`, side: side as 'home' | 'away', goalkeeper: false, role: 'MID', slot: { depth: 0.5, lateral: 0.5 },
            attributes: { pac: 70, sho: 70, pas: 70, dri: 70, def: 70, phy: 70 }, fit: 1, traits: [], onPitch: true, pos: { x: 40 + index * 30, y: 34 }
        }))
        const engine = createMatch({ seed: 2, players, openPlay: { ball: { x: 55, y: 34 }, velocity: { x: 0, y: 0 } } })
        let checked = 0
        for (let step = 0; step < 200; step += 1) {
            engine.step()
            const owner = engine.state.players.find((player) => player.id === engine.state.ball.ownerId)
            if (owner) {
                assert.ok(Math.hypot(owner.pos.x - engine.state.ball.pos.x, owner.pos.y - engine.state.ball.pos.y) <= 1.2)
                checked += 1
            }
        }
        assert.ok(checked > 0)
    })

    test('odds multipliers stay inside (0, 1)', () => {
        assert.equal(oddsMultiply(0.5, 1), 0.5)
        assert.ok(oddsMultiply(0.9, 3) < 1)
        assert.ok(Math.abs(oddsMultiply(0.4, 1.6) - 0.5161) < 1e-3)
    })

    test('the renderer never interpolates into a cut frame', () => {
        const store = new FrameStore()
        store.push([{ t: 0, ball: [10, 10, 0], owner: -1, positions: [10, 10] }, { t: 0.2, ball: [52.5, 34, 0], owner: -1, positions: [52, 34], cut: 'all' }])
        assert.deepEqual(store.position(0, 0.1), { x: 10, y: 10 })
        assert.equal(store.sample(0.1)!.ballMix, 0)
    })
})
