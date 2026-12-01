// Headless analytical checks for MatchCore. Prints measurements, not just pass/fail.
// Run: node --no-warnings --import ./tests/register.mjs scripts/matchcore-analysis.ts
import { createMatch, type CorePlayerSetup } from '../src/matchcore/engine.ts'
import { runScenario, SCENARIOS, type Scenario } from '../src/matchcore/scenarios.ts'
import type { MatchState, PlayerState } from '../src/matchcore/types.ts'
import { FrameStore } from '../src/match/stage.ts'
import { findOpponent, opponentSide } from '../src/simulation/opponents/index.ts'
import { LiveMatch } from '../src/simulation/live/liveMatch.ts'
import type { MatchEvent } from '../src/simulation/live/types.ts'
import { presetTactics } from '../src/simulation/tactics.ts'

const r = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits
const speed = (player: PlayerState) => Math.hypot(player.vel.x, player.vel.y)
const scenario = (id: string) => SCENARIOS.find((item) => item.id === id)!
const section = (title: string) => console.log(`\n== ${title}`)

// --- A. Sprint race and Quick Burst --------------------------------------------------------------------------------
const race = (setup: Scenario, marks: number[]) => {
    const times = new Map<string, Record<number, number>>()
    const top = new Map<string, number>()
    const caps = new Map<string, number>()
    runScenario(setup, ({ t, state }) => {
        state.players.forEach((player) => {
            caps.set(player.id, player.caps.topSpeed)
            top.set(player.id, Math.max(top.get(player.id) ?? 0, speed(player)))
            const entry = times.get(player.id) ?? {}
            marks.forEach((mark) => {
                if (entry[mark] === undefined && player.pos.x - 20 >= mark) entry[mark] = r(t)
            })
            times.set(player.id, entry)
        })
    })
    return [...times.entries()].map(([id, entry]) => ({ id, ...Object.fromEntries(marks.map((mark) => [`t${mark}m`, entry[mark] ?? '-'])), maxSpeed: r(top.get(id)!), topSpeedCap: r(caps.get(id)!) }))
}

section('A. Sprint race from standing (seconds to distance, m/s)')
console.table(race(scenario('sprint'), [5, 10, 30, 60]))

section('Quick Burst: same PAC 70, burst vs none (speed after s, m/s)')
const burst: Scenario = {
    ...scenario('sprint'),
    id: 'burst',
    setup: {
        ...scenario('sprint').setup,
        players: scenario('sprint').setup.players.map((player, index) => ({ ...player, attributes: { ...player.attributes, pac: 70 }, traits: index === 0 ? ['quick-burst'] : [] }))
    }
}
const burstSpeeds = new Map<string, number[]>()
let burstCounters: unknown[] = []
const burstEngine = runScenario(burst, ({ t, state }) => {
    if ([0.5, 1, 1.5, 3, 6].some((mark) => Math.abs(t - mark) < 1e-6)) state.players.forEach((player) => burstSpeeds.set(player.id, [...(burstSpeeds.get(player.id) ?? []), r(speed(player))]))
})
burstCounters = [...burstEngine.state.traitCounters.values()]
console.table([...burstSpeeds.entries()].map(([id, values]) => ({ id: id === 'home:fast' ? 'quick-burst' : 'no trait', 's0.5': values[0], s1: values[1], 's1.5': values[2], s3: values[3], s6: values[4], topSpeedCap: r(burstEngine.state.players.find((player) => player.id === id)!.caps.topSpeed) })))
console.log('trait counters', JSON.stringify(burstCounters))

// --- B/C. Turning and dribbling ------------------------------------------------------------------------------------
section('B. Zig-zag course, same PAC (finish time and mean speed)')
const course = (setup: Scenario) => {
    const finish = new Map<string, number>()
    const distanceRun = new Map<string, number>()
    const last = new Map<string, { x: number; y: number }>()
    runScenario(setup, ({ t, state }) => {
        state.players.forEach((player) => {
            const before = last.get(player.id)
            if (before && !finish.has(player.id)) distanceRun.set(player.id, (distanceRun.get(player.id) ?? 0) + Math.hypot(player.pos.x - before.x, player.pos.y - before.y))
            last.set(player.id, { ...player.pos })
            if (!finish.has(player.id) && player.pos.x >= 69) finish.set(player.id, t)
        })
    })
    return [...finish.entries()].map(([id, t]) => ({ id, finish: r(t), meanSpeed: r((distanceRun.get(id) ?? 0) / t) }))
}
console.table(course(scenario('turning')))

section('C. Dribbling slalom with a defender (carrier speed while in control, contests)')
console.table(['dribble-elite', 'dribble-basic'].map((id) => {
    let carryTime = 0
    let carryDistance = 0
    const counts: Record<string, number> = {}
    let lost: number | null = null
    let prev: { x: number; y: number } | null = null
    runScenario(scenario(id), ({ state, events }) => {
        events.forEach((event) => (counts[event.type] = (counts[event.type] ?? 0) + 1))
        const carrier = state.players.find((player) => player.id === 'home:carrier')!
        if (state.ball.ownerId === carrier.id) {
            carryTime += 0.05
            if (prev) carryDistance += Math.hypot(carrier.pos.x - prev.x, carrier.pos.y - prev.y)
            prev = { ...carrier.pos }
        } else if (lost === null && state.t > 0.2) lost = r(state.t)
    })
    return { id, carrySeconds: r(carryTime), meanCarrySpeed: r(carryDistance / Math.max(0.05, carryTime)), firstLoss: lost ?? 'kept', tacklesWon: counts.tackle ?? 0, defenderBeaten: counts.dribble ?? 0, shots: counts.shot ?? 0 }
}))

// --- PHY fatigue ---------------------------------------------------------------------------------------------------
section('PHY fatigue: 10 minutes of repeated 40 m sprints (stamina left)')
const shuttle = (id: string, phy: number, y: number): CorePlayerSetup => ({
    id, side: id.startsWith('home') ? 'home' : 'away', goalkeeper: false, role: 'MID', slot: { depth: 0.5, lateral: 0.5 }, attributes: { pac: 75, sho: 70, pas: 70, dri: 70, def: 70, phy }, fit: 1, traits: [], onPitch: true, pos: { x: 30, y },
    directive: { kind: 'moveTo', waypoints: Array.from({ length: 200 }, (_, index) => ({ x: index % 2 ? 30 : 70, y })), urgency: 1 }
})
const fatigue = createMatch({ seed: 1, players: [shuttle('home:phy90', 90, 30), shuttle('away:phy50', 50, 38)], openPlay: { ball: { x: 100, y: 66 } } })
const staminaAt: Record<string, number[]> = {}
for (let step = 1; step <= 600 / 0.05; step += 1) {
    fatigue.step()
    if (step % (120 / 0.05) === 0) fatigue.state.players.forEach((player) => (staminaAt[player.id] = [...(staminaAt[player.id] ?? []), r(player.stamina)]))
}
console.table(Object.entries(staminaAt).map(([id, values]) => ({ id, m2: values[0], m4: values[1], m6: values[2], m8: values[3], m10: values[4], topSpeedNow: r(fatigue.state.players.find((player) => player.id === id)!.caps.topSpeed * (1 - 0.22 * (1 - fatigue.state.players.find((player) => player.id === id)!.stamina))) })))

// --- D–G. Passing, through ball, shooting, misses ------------------------------------------------------------------
section('D–G. Ball actions and restarts')
const ballSummary = (id: string) => {
    const lines: string[] = []
    let maxStep = 0
    let prev: { x: number; y: number } | null = null
    let restart: string | null = null
    runScenario(scenario(id), ({ state, events, cut }) => {
        if (prev && !cut) maxStep = Math.max(maxStep, Math.hypot(state.ball.pos.x - prev.x, state.ball.pos.y - prev.y))
        prev = { ...state.ball.pos }
        events.forEach((event) => {
            if (['pass', 'pass_completed', 'interception', 'shot', 'goal', 'save', 'miss', 'blocked', 'tackle', 'goal_kick', 'corner', 'throw_in', 'keeper_claim'].includes(event.type)) lines.push(`${r(event.t, 1)}s ${event.type}${event.route ? `(${event.route})` : ''} ${event.playerId ?? ''} @(${event.x},${event.y})`)
        })
        if (!restart && state.restart) restart = `${state.restart.kind} → ${state.restart.side} at (${r(state.restart.spot.x, 1)}, ${r(state.restart.spot.y, 1)})`
    })
    console.log(`${id}: max ball step ${r(maxStep)} m (${r(maxStep / 0.05, 1)} m/s)${restart ? ` · restart: ${restart}` : ''}`)
    lines.slice(0, 8).forEach((line) => console.log(`   ${line}`))
}
;['passing', 'through', 'shot', 'miss-right', 'miss-left'].forEach(ballSummary)

// --- H. Determinism ------------------------------------------------------------------------------------------------
section('H. 3v3 determinism and summary')
const fingerprint = () => {
    const events: string[] = []
    const engine = runScenario(scenario('small-sided'), ({ events: stepEvents }) => stepEvents.forEach((event) => events.push(`${event.t}|${event.type}|${event.playerId}|${event.x}|${event.y}`)))
    return { events, positions: engine.state.players.map((player) => `${player.pos.x.toFixed(6)},${player.pos.y.toFixed(6)}`).join(';'), score: engine.state.score }
}
const first = fingerprint()
const second = fingerprint()
const kinds: Record<string, number> = {}
first.events.forEach((line) => (kinds[line.split('|')[1]!] = (kinds[line.split('|')[1]!] ?? 0) + 1))
console.log(`identical events: ${JSON.stringify(first.events) === JSON.stringify(second.events)} (${first.events.length}) · identical final positions: ${first.positions === second.positions} · score ${first.score.home}-${first.score.away}`)
console.log('events', JSON.stringify(kinds))

// --- Full 11v11 match: continuity, possession, direction, restarts -------------------------------------------------
section('Full 11v11 match (Malaysian League XI mirror, seed 5): continuity and laws')
const setup = { home: opponentSide(findOpponent('malaysian-league')), away: opponentSide(findOpponent('malaysian-league')), seed: 5, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: [] as ('home' | 'away')[] }
const live = new LiveMatch(setup)
const state: MatchState = live.core.state
const reach = (player: PlayerState) => (player.goalkeeper ? Math.max(1.1 + player.caps.diveReach, player.caps.claimReach) : 1)
const continuity = { steps: 0, cuts: { ball: 0, all: 0 } as Record<string, number>, maxPlayerStep: 0, overSpeed: 0, maxBallStep: 0, ballJumps: 0 }
const gains: Record<string, number> = {}
let maxGainDistance = 0
let lastOwner: string | null = null
const before = new Map<string, { x: number; y: number } | null>()
let ballBefore = { ...state.ball.pos }
const directions = { shots: 0, wrongWay: 0, goals: 0, goalWrongEnd: 0, goalKicks: 0, goalKickWrong: 0, corners: 0, cornerWrong: 0 }
const allEvents: MatchEvent[] = []
while (!live.isFinished) {
    const chunk = live.advance(live.time + 0.025)
    allEvents.push(...chunk.events)
    const cut = chunk.frames.at(-1)?.cut ?? null
    continuity.steps += 1
    if (cut) continuity.cuts[cut] = (continuity.cuts[cut] ?? 0) + 1
    state.players.forEach((player) => {
        const prev = before.get(player.id)
        if (prev && player.onPitch && cut !== 'all') {
            const step = Math.hypot(player.pos.x - prev.x, player.pos.y - prev.y)
            continuity.maxPlayerStep = Math.max(continuity.maxPlayerStep, step)
            if (step > player.caps.topSpeed * 0.05 * 1.02) continuity.overSpeed += 1
        }
        before.set(player.id, player.onPitch ? { ...player.pos } : null)
    })
    if (!cut) {
        const step = Math.hypot(state.ball.pos.x - ballBefore.x, state.ball.pos.y - ballBefore.y)
        continuity.maxBallStep = Math.max(continuity.maxBallStep, step)
        if (step > 2) continuity.ballJumps += 1
    }
    ballBefore = { ...state.ball.pos }
    const owner = state.ball.status === 'controlled' ? state.ball.ownerId : null
    if (owner && owner !== lastOwner) {
        const player = state.players.find((candidate) => candidate.id === owner)!
        const cause = chunk.events.map((event) => event.type).find((type) => ['pass_completed', 'interception', 'possession_change', 'save', 'keeper_claim', 'kickoff', 'throw_in', 'goal_kick', 'corner'].includes(type)) ?? 'collect (own team, no event)'
        gains[cause] = (gains[cause] ?? 0) + 1
        const gap = Math.hypot(player.pos.x - state.ball.pos.x, player.pos.y - state.ball.pos.y)
        maxGainDistance = Math.max(maxGainDistance, gap / reach(player))
    }
    lastOwner = owner
    // Resume after measuring: the half-time line-up is a marked cut on the next frame.
    if (live.isAtHalfTime) {
        live.resumeSecondHalf()
        before.clear()
        ballBefore = { ...state.ball.pos }
    }
    chunk.events.forEach((event) => {
        const attacking = (side: 'home' | 'away') => state.teams[side].attackDir
        if (event.type === 'shot' && event.side) {
            directions.shots += 1
            // Wrong way = more than 90° away from the direction to the target goal's centre.
            const goal = { x: attacking(event.side) > 0 ? 105 : 0, y: 34 }
            const toGoal = { x: goal.x - state.ball.pos.x, y: goal.y - state.ball.pos.y }
            if (state.ball.action?.kind === 'shot' && state.ball.vel.x * toGoal.x + state.ball.vel.y * toGoal.y <= 0) directions.wrongWay += 1
        }
        if (event.type === 'goal' && event.side) {
            directions.goals += 1
            if ((attacking(event.side) > 0 ? 105 : 0) !== event.x) directions.goalWrongEnd += 1
        }
        if (event.type === 'goal_kick' && event.side) {
            directions.goalKicks += 1
            if (Math.abs(event.x - (attacking(event.side) > 0 ? 5.5 : 99.5)) > 0.5) directions.goalKickWrong += 1
        }
        if (event.type === 'corner' && event.side) {
            directions.corners += 1
            if (Math.abs(event.x - (attacking(event.side) > 0 ? 104.5 : 0.5)) > 0.5) directions.cornerWrong += 1
        }
    })
}
console.log(`steps ${continuity.steps} · cuts ${JSON.stringify(continuity.cuts)} · max player step ${r(continuity.maxPlayerStep, 3)} m (${r(continuity.maxPlayerStep / 0.05)} m/s) · steps over top speed ${continuity.overSpeed}`)
console.log(`max ball step without cut ${r(continuity.maxBallStep)} m (${r(continuity.maxBallStep / 0.05, 1)} m/s) · ball jumps > 2 m without cut ${continuity.ballJumps}`)
console.log(`control gained by: ${JSON.stringify(gains)} · max distance at gain ${r(maxGainDistance)} × reach`)
console.log(`shots ${directions.shots} (struck away from target goal: ${directions.wrongWay}) · goals ${directions.goals} (wrong end: ${directions.goalWrongEnd}) · goal kicks ${directions.goalKicks} (wrong spot/team: ${directions.goalKickWrong}) · corners ${directions.corners} (wrong spot/team: ${directions.cornerWrong})`)
console.log(`score ${state.score.home}-${state.score.away} · possession ${live.snapshot().possession.home}/${live.snapshot().possession.away}`)

// --- Playback independence and interpolation cuts -------------------------------------------------------------------
section('Playback independence and renderer cuts')
const replayEvents = (chunk: number) => {
    const match = new LiveMatch({ ...setup, matchLengthSeconds: 900 })
    const events: MatchEvent[] = []
    while (!match.isFinished) {
        events.push(...match.advance(match.time + chunk).events)
        if (match.isAtHalfTime) match.resumeSecondHalf()
    }
    return JSON.stringify(events)
}
console.log(`same events whether the worker advances 1 s or 120 s at a time: ${replayEvents(1) === replayEvents(120)}`)
const store = new FrameStore()
store.push([{ t: 0, ball: [10, 10, 0], owner: -1, positions: [10, 10] }, { t: 0.2, ball: [52.5, 34, 0], owner: -1, positions: [52, 34], cut: 'all' }])
const mid = store.sample(0.1)!
console.log(`interpolation into a cut frame at t=0.1: player x ${store.position(0, 0.1)!.x} (held at 10), ball mix ${mid.ballMix} (0 = held)`)
