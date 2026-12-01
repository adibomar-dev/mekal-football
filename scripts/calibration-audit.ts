// Read-only calibration audit for MatchCore. Measures activity, balance, attributes, shooting, traits and presentation.
// Run: node --no-warnings --import ./tests/register.mjs scripts/calibration-audit.ts <section> [matches]
// Sections: activity | matchups | attributes | traits | presentation
import { findFormation } from '../src/data/formations.ts'
import { PLACEHOLDER_SQUAD } from '../src/data/placeholderSquad.ts'
import { addWindow, ORDINARY_RATE, triggerFor, type HighlightMode, type HighlightWindow } from '../src/match/highlights.ts'
import { resolveConfig, type ConfigOverrides } from '../src/matchcore/config/index.ts'
import { createMatch, type CorePlayerSetup } from '../src/matchcore/engine.ts'
import { deriveCapabilities } from '../src/matchcore/systems/attributes.ts'
import { baseTackleChance, attemptTackle } from '../src/matchcore/actions/tackle.ts'
import { interceptChance } from '../src/matchcore/actions/intercept.ts'
import { range } from '../src/matchcore/utils/probability.ts'
import { buildMekalSide } from '../src/simulation/adapters/squadAdapter.ts'
import { LiveMatch } from '../src/simulation/live/liveMatch.ts'
import { computeStats } from '../src/simulation/live/stats.ts'
import type { MatchEvent, MatchSnapshot } from '../src/simulation/live/types.ts'
import { findOpponent, OPPONENTS, opponentSide } from '../src/simulation/opponents/index.ts'
import { presetTactics } from '../src/simulation/tactics.ts'
import type { SimSideInput } from '../src/simulation/types.ts'
import { computeOverall } from '../src/utils/playerRating.ts'
import { evaluateLineup } from '../src/utils/squadAnalysis.ts'
import { autoPickLineup } from '../src/utils/squadSelection.ts'

const [section = 'activity', countArg] = process.argv.slice(2)
const N = Number(countArg ?? 6)
const r = (value: number, digits = 2) => (Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : value)
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)
const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b)
    return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)]! : NaN
}

// --- Sides ---------------------------------------------------------------------------------------------------------
const formation = findFormation('4-3-3')
const lineup = autoPickLineup(formation, PLACEHOLDER_SQUAD)
const entries = evaluateLineup(formation, lineup, new Map(PLACEHOLDER_SQUAD.map((player) => [player.id, player])))
const usedIds = new Set(Object.values(lineup))
const mekal = buildMekalSide({ formation, entries, bench: PLACEHOLDER_SQUAD.filter((player) => !usedIds.has(player.id)).slice(0, 7), captainId: null })
const sideOvr = (side: SimSideInput) => r(mean(side.starters.map((player) => computeOverall(player.slotPosition, player.attributes) * player.fitMultiplier)), 1)
const strip = (side: SimSideInput): SimSideInput => ({ ...side, starters: side.starters.map((player) => ({ ...player, playstyles: [] })), bench: side.bench.map((player) => ({ ...player, playstyles: [] })) })

interface Played {
    events: MatchEvent[]
    snapshot: MatchSnapshot
    match: LiveMatch
    stepStats?: StepStats
}

interface StepStats {
    sequences: { side: string; duration: number; passes: number; endedInShot: boolean }[]
    decisions: Record<string, number>
    passDirection: Record<string, number>
    regainToShot: number[]
    controlSwitches: number
}

const play = (home: SimSideInput, away: SimSideInput, seed: number, perStep = false, overrides: ConfigOverrides = {}): Played => {
    const match = new LiveMatch({ home, away, seed, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: [] }, overrides)
    const events: MatchEvent[] = []
    let snapshot = match.snapshot()
    if (!perStep) {
        while (!match.isFinished) {
            const chunk = match.advance(match.time + 120)
            events.push(...chunk.events)
            snapshot = chunk.snapshot
            if (match.isAtHalfTime) match.resumeSecondHalf()
        }
        return { events, snapshot, match }
    }
    const state = match.core.state
    const stats: StepStats = { sequences: [], decisions: {}, passDirection: {}, regainToShot: [], controlSwitches: 0 }
    let current: { side: string; start: number; passes: number } | null = null
    const lastDecision = new Map<string, number>()
    let lastOwner: string | null = null
    while (!match.isFinished) {
        const chunk = match.advance(match.time + 0.025)
        events.push(...chunk.events)
        snapshot = chunk.snapshot
        const owner = state.ball.status === 'controlled' ? state.players.find((player) => player.id === state.ball.ownerId) : undefined
        // Possession sequences: from a team gaining control until the other team gains it (or a dead ball).
        const side = state.possession.lastSide
        if (state.lifecycle !== 'open_play' || !side) {
            if (current) stats.sequences.push({ side: current.side, duration: state.t - current.start, passes: current.passes, endedInShot: false })
            current = null
        } else if (!current || current.side !== side) {
            if (current) {
                stats.sequences.push({ side: current.side, duration: state.t - current.start, passes: current.passes, endedInShot: false })
                stats.controlSwitches += 1
            }
            current = { side, start: state.t, passes: 0 }
        }
        chunk.events.forEach((event) => {
            if (event.type === 'pass_completed' && current && event.side === current.side) current.passes += 1
            if (event.type === 'shot' && current) {
                stats.regainToShot.push(state.t - current.start)
                stats.sequences.push({ side: current.side, duration: state.t - current.start, passes: current.passes, endedInShot: true })
                current = { side: current.side, start: state.t, passes: 0 }
            }
            if (event.type === 'pass' && event.side) {
                const dir = state.teams[event.side].attackDir
                const target = state.ball.action?.target
                if (target) {
                    const dx = (target.x - event.x) * dir
                    const dy = Math.abs(target.y - event.y)
                    const key = dx > Math.max(5, dy * 0.5) ? 'forward' : dx < -Math.max(3, dy * 0.5) ? 'backward' : 'sideways'
                    stats.passDirection[key] = (stats.passDirection[key] ?? 0) + 1
                }
            }
        })
        // Carrier decisions: a new decision moves nextDecisionAt forward.
        // A shot or pass releases the ball, so look at the carrier before this step (kept in lastOwner).
        const released = chunk.events.find((event) => (event.type === 'pass' || event.type === 'shot') && event.playerId === lastOwner)
        if (released && !['kickoff', 'throw_in', 'goal_kick', 'corner'].includes(released.route ?? '')) stats.decisions[released.type] = (stats.decisions[released.type] ?? 0) + 1
        if (owner && owner.id === lastOwner && !released) {
            const previous = lastDecision.get(owner.id)
            if (previous !== undefined && owner.nextDecisionAt > previous + 1e-6 && (owner.intent.kind === 'dribble' || owner.intent.kind === 'hold')) {
                stats.decisions[owner.intent.kind] = (stats.decisions[owner.intent.kind] ?? 0) + 1
            }
        }
        if (owner) lastDecision.set(owner.id, owner.nextDecisionAt)
        lastOwner = owner?.id ?? null
        if (match.isAtHalfTime) match.resumeSecondHalf()
    }
    return { events, snapshot, match, stepStats: stats }
}

const shotsOf = (events: MatchEvent[]) => events.filter((event) => event.type === 'shot')
const goalX = (event: MatchEvent, match: LiveMatch) => {
    const dir = event.period === 1 ? (event.side === 'home' ? 1 : -1) : event.side === 'home' ? -1 : 1
    void match
    return dir > 0 ? 105 : 0
}
const shotDistance = (event: MatchEvent, match: LiveMatch) => Math.hypot(event.x - goalX(event, match), event.y - 34)
const outcomeOf = (shot: MatchEvent, events: MatchEvent[]) => events.find((event) => event.t >= shot.t && event.t <= shot.t + 4 && ['goal', 'save', 'miss', 'blocked'].includes(event.type))?.type ?? 'none'

// --- Section: activity -------------------------------------------------------------------------------------------
if (section === 'activity') {
    const league = opponentSide(findOpponent('malaysian-league'))
    const rows: Record<string, number>[] = []
    const all = { sequences: [] as StepStats['sequences'], decisions: {} as Record<string, number>, passDirection: {} as Record<string, number>, regain: [] as number[], shotGaps: [] as number[], goalGaps: [] as number[], firstShot: [] as number[], perTen: new Array(9).fill(0) as number[], distances: [] as { d: number; outcome: string; xg: number }[] }
    for (let seed = 1; seed <= N; seed += 1) {
        const { events, snapshot, match, stepStats } = play(league, { ...league, name: 'League B' }, seed, true)
        const stats = computeStats(events, snapshot, match.roster).teams
        const sum = (key: keyof typeof stats.home) => (stats.home[key] as number) + (stats.away[key] as number)
        const shots = shotsOf(events)
        const goals = events.filter((event) => event.type === 'goal')
        goals.forEach((goal) => (all.perTen[Math.min(8, Math.floor(goal.t / 600))] += 1))
        shots.forEach((shot, index) => index && all.shotGaps.push(shot.t - shots[index - 1]!.t))
        goals.forEach((goal, index) => index && all.goalGaps.push(goal.t - goals[index - 1]!.t))
        if (shots[0]) all.firstShot.push(shots[0].t)
        shots.forEach((shot) => all.distances.push({ d: shotDistance(shot, match), outcome: outcomeOf(shot, events), xg: shot.chance ?? 0 }))
        all.sequences.push(...stepStats!.sequences)
        all.regain.push(...stepStats!.regainToShot)
        Object.entries(stepStats!.decisions).forEach(([key, value]) => (all.decisions[key] = (all.decisions[key] ?? 0) + value))
        Object.entries(stepStats!.passDirection).forEach(([key, value]) => (all.passDirection[key] = (all.passDirection[key] ?? 0) + value))
        const count = (type: string) => events.filter((event) => event.type === type).length
        rows.push({
            seed, goals: snapshot.score.home + snapshot.score.away, shots: sum('shots'), onTarget: sum('shotsOnTarget'), passes: sum('passes'), completed: sum('passesCompleted'),
            tackles: sum('tackles'), interceptions: sum('interceptions'), controlSwitches: stepStats!.controlSwitches, possessionChangeEvents: count('possession_change'), dribblesBeat: count('dribble'),
            corners: sum('corners'), fouls: sum('fouls'), restarts: count('throw_in') + count('goal_kick') + count('corner') + count('kickoff'), saves: sum('saves'), blocked: count('blocked')
        })
    }
    console.log(`Malaysian League XI mirror, ${N} seeds (per-step)`)
    console.table(rows)
    const keys = Object.keys(rows[0]!).filter((key) => key !== 'seed')
    console.log('mean per match', Object.fromEntries(keys.map((key) => [key, r(mean(rows.map((row) => row[key]!)), 1)])))
    console.log('goals per 10-minute interval (total over seeds):', all.perTen.join(' '))
    const seq = all.sequences.filter((item) => item.duration > 0.2)
    console.log(`possession sequences: ${seq.length} · mean duration ${r(mean(seq.map((item) => item.duration)), 1)} s · median ${r(median(seq.map((item) => item.duration)), 1)} s · mean completed passes ${r(mean(seq.map((item) => item.passes)))} · ≥5 passes ${r((seq.filter((item) => item.passes >= 5).length / seq.length) * 100, 1)}% · ended in a shot ${r((seq.filter((item) => item.endedInShot).length / seq.length) * 100, 1)}%`)
    console.log(`time between shots: mean ${r(mean(all.shotGaps), 0)} s · between goals: mean ${r(mean(all.goalGaps), 0)} s · kickoff → first shot: mean ${r(mean(all.firstShot), 0)} s, median ${r(median(all.firstShot), 0)} s · sequence start → shot: mean ${r(mean(all.regain), 1)} s, median ${r(median(all.regain), 1)} s`)
    const decisionTotal = Object.values(all.decisions).reduce((a, b) => a + b, 0)
    console.log('carrier decisions %', Object.fromEntries(Object.entries(all.decisions).sort((a, b) => b[1] - a[1]).map(([key, value]) => [key, r((value / decisionTotal) * 100, 1)])), `(decisions per match ${r(decisionTotal / N, 0)})`)
    const passTotal = Object.values(all.passDirection).reduce((a, b) => a + b, 0)
    console.log('pass direction %', Object.fromEntries(Object.entries(all.passDirection).map(([key, value]) => [key, r((value / passTotal) * 100, 1)])))
    const bands = [[0, 6], [6, 12], [12, 18], [18, 25], [25, 40]]
    console.table(bands.map(([lo, hi]) => {
        const list = all.distances.filter((shot) => shot.d >= lo! && shot.d < hi!)
        const share = (outcome: string) => r((list.filter((shot) => shot.outcome === outcome).length / Math.max(1, list.length)) * 100, 1)
        return { band: `${lo}-${hi} m`, shots: list.length, perMatch: r(list.length / N, 1), goalPct: share('goal'), savePct: share('save'), missPct: share('miss'), blockedPct: share('blocked'), meanXg: r(mean(list.map((shot) => shot.xg))) }
    }))
    const xgSum = all.distances.reduce((sum, shot) => sum + shot.xg, 0)
    console.log(`xG per match ${r(xgSum / N, 2)} vs goals per match ${r(mean(rows.map((row) => row.goals!)), 2)}`)
}

// --- Section: matchups ---------------------------------------------------------------------------------------------
if (section === 'matchups') {
    console.log(`Mekal test XI (placeholder squad, 4-3-3) mean slot OVR ${sideOvr(mekal)}, guests ${mekal.starters.filter((player) => player.guest).length}, traits in XI: ${mekal.starters.flatMap((player) => player.playstyles).join(', ')}`)
    const fixtures: [string, SimSideInput, SimSideInput][] = [
        ...OPPONENTS.map((opponent): [string, SimSideInput, SimSideInput] => [`Mekal v ${opponent.name} (${opponent.overall})`, mekal, opponentSide(opponent)]),
        ['Malaysian League mirror', opponentSide(findOpponent('malaysian-league')), opponentSide(findOpponent('malaysian-league'))],
        ['Mekal v Mekal (mirror)', mekal, mekal],
        ['World v Mekal (Mekal away)', opponentSide(findOpponent('world')), mekal],
        ['Mekal (no traits) v World (no traits)', strip(mekal), strip(opponentSide(findOpponent('world')))]
    ]
    const rows = fixtures.map(([label, home, away]) => {
        const games = Array.from({ length: N }, (_, index) => play(home, away, 100 + index))
        const scores = games.map((game) => [game.snapshot.score.home, game.snapshot.score.away] as [number, number])
        const teams = games.map((game) => computeStats(game.events, game.snapshot, game.match.roster).teams)
        const xg = (side: 'home' | 'away') => mean(games.map((game) => shotsOf(game.events).filter((shot) => shot.side === side).reduce((sum, shot) => sum + (shot.chance ?? 0), 0)))
        const earlyConceded = mean(games.map((game) => game.events.filter((event) => event.type === 'goal' && event.side === 'away' && event.t < 600).length))
        const tackleRate = (side: 'home' | 'away') => {
            const won = games.reduce((sum, game) => sum + game.events.filter((event) => event.type === 'tackle' && event.side === side).length, 0)
            const lost = games.reduce((sum, game) => sum + game.events.filter((event) => event.type === 'dribble' && event.side !== side).length, 0)
            return r((won / Math.max(1, won + lost)) * 100, 0)
        }
        return {
            fixture: label,
            n: N,
            avg: `${r(mean(scores.map((s) => s[0])), 1)}-${r(mean(scores.map((s) => s[1])), 1)}`,
            median: `${median(scores.map((s) => s[0]))}-${median(scores.map((s) => s[1]))}`,
            'W/D/L': `${scores.filter((s) => s[0] > s[1]).length}/${scores.filter((s) => s[0] === s[1]).length}/${scores.filter((s) => s[0] < s[1]).length}`,
            poss: r(mean(teams.map((team) => team.home.possession)), 0),
            shots: `${r(mean(teams.map((team) => team.home.shots)), 1)}/${r(mean(teams.map((team) => team.away.shots)), 1)}`,
            xG: `${r(xg('home'), 1)}/${r(xg('away'), 1)}`,
            passPct: `${r(mean(teams.map((team) => (team.home.passesCompleted / Math.max(1, team.home.passes)) * 100)), 0)}/${r(mean(teams.map((team) => (team.away.passesCompleted / Math.max(1, team.away.passes)) * 100)), 0)}`,
            tacklePct: `${tackleRate('home')}/${tackleRate('away')}`,
            awayGoals0to10: r(earlyConceded, 1),
            margin5plus: scores.filter((s) => Math.abs(s[0] - s[1]) >= 5).length,
            totals: scores.map((s) => s[0] + s[1]).sort((a, b) => a - b).join(',')
        }
    })
    console.table(rows)
}

// --- Section: attributes -------------------------------------------------------------------------------------------
if (section === 'attributes') {
    const config = resolveConfig()
    const values = [40, 60, 70, 80, 90, 99]
    const base = { pac: 70, sho: 70, pas: 70, dri: 70, def: 70, phy: 70 }
    const caps = (key: keyof typeof base, value: number, keeper = false) => deriveCapabilities({ ...base, [key]: value }, keeper, 1, config.attributes)
    const at15 = (sigma: number) => r(15 * Math.tan(sigma), 2)
    console.log('Capabilities by attribute rating (others 70). Lateral errors in metres at the stated distance.')
    console.table(values.map((value) => ({
        rating: value,
        'PAC top m/s': r(caps('pac', value).topSpeed), 'PAC acc m/s²': r(caps('pac', value).acceleration),
        'DRI turn rad/s': r(caps('dri', value).turnRate), 'DRI carry': r(caps('dri', value).carrySpeed), 'DRI touch': r(caps('dri', value).firstTouch), 'DRI resist': r(caps('dri', value).pressResistance),
        'SHO σ@15m': at15(caps('sho', value).shotError), 'SHO speed': r(caps('sho', value).shotSpeed), 'PAS σ@25m': r(25 * Math.tan(caps('pas', value).passError), 2),
        'DEF tackle': r(caps('def', value).tackle), 'DEF intercept': r(caps('def', value).intercept), 'DEF react s': r(caps('def', value).reaction),
        'PHY drain×': r(caps('phy', value).staminaDrain), 'PHY strength': r(caps('phy', value).strength)
    })))
    console.log('Goalkeeper (DIV=pac, HAN=sho, KIC=pas, REF=dri, SPD=def, POS=phy)')
    console.table(values.map((value) => {
        const keeper = deriveCapabilities({ pac: value, sho: value, pas: value, dri: value, def: value, phy: value }, true, 1, config.attributes)
        return { rating: value, diveReach: r(keeper.diveReach), reflex: r(keeper.reflex), handling: r(keeper.handling), topSpeed: r(keeper.topSpeed), claimReach: r(keeper.claimReach), positioning: r(keeper.positioning) }
    }))
    // Duel probabilities with both players on the same rating.
    console.log('Head-to-head contests, attacker vs defender both at the stated rating (and vs a 70 opponent)')
    const player = (value: number) => ({ caps: deriveCapabilities({ pac: value, sho: value, pas: value, dri: value, def: value, phy: value }, false, 1, config.attributes), facing: 0, pos: { x: 0, y: 0 }, traits: [], goalkeeper: false })
    console.table(values.map((value) => {
        const defender = { ...player(value), pos: { x: 1, y: 0 } }
        const average = { ...player(70), pos: { x: 1, y: 0 } }
        return {
            rating: value,
            'tackle v same': r(baseTackleChance(defender as never, player(value) as never, config)),
            'tackle v 70 carrier': r(baseTackleChance(defender as never, player(70) as never, config)),
            '70 tackles them': r(baseTackleChance(average as never, player(value) as never, config)),
            'intercept 15 m/s': r(interceptChance(player(value) as never, 15, 0.3, config)),
            'touch ideal': r(player(value).caps.firstTouch)
        }
    }))
    // Team averages of the opponent sides (skill compounding across a team).
    console.log('Mean outfield attributes and derived capabilities per side')
    console.table([...OPPONENTS.map((opponent) => opponentSide(opponent)), mekal].map((side) => {
        const outfield = side.starters.filter((player) => player.slotPosition !== 'GK')
        const keeper = side.starters.find((player) => player.slotPosition === 'GK')!
        const avg = (key: keyof typeof base) => mean(outfield.map((player) => player.attributes[key] * player.fitMultiplier))
        const derived = outfield.map((player) => deriveCapabilities(player.attributes, false, player.fitMultiplier, config.attributes))
        const keeperCaps = deriveCapabilities(keeper.attributes, true, keeper.fitMultiplier, config.attributes)
        return {
            side: side.name, ovr: sideOvr(side), pac: r(avg('pac'), 0), sho: r(avg('sho'), 0), pas: r(avg('pas'), 0), dri: r(avg('dri'), 0), def: r(avg('def'), 0), phy: r(avg('phy'), 0),
            topSpeed: r(mean(derived.map((c) => c.topSpeed))), touch: r(mean(derived.map((c) => c.firstTouch))), tackle: r(mean(derived.map((c) => c.tackle))), shotErr: r(mean(derived.map((c) => c.shotError)), 3),
            gkReflex: r(keeperCaps.reflex), gkDive: r(keeperCaps.diveReach)
        }
    }))
    console.log('range() clamps skill to [0,1]: ratings below', config.attributes.ratingFloor, 'all map to the floor value; fit multiplier scales the rating before normalising.')
    void range
}

// --- Section: traits ----------------------------------------------------------------------------------------------
if (section === 'traits') {
    const config = resolveConfig()
    const attrs = { pac: 80, sho: 70, pas: 70, dri: 70, def: 80, phy: 70 }
    const runner = (id: string, side: 'home' | 'away', y: number, traits: string[], start: { x: number; vx: number }, waypoints: { x: number; y: number }[]): CorePlayerSetup => ({
        id, side, goalkeeper: false, role: 'MID', slot: { depth: 0.5, lateral: 0.5 }, attributes: attrs, fit: 1, traits, onPitch: true,
        pos: { x: start.x, y }, vel: { x: start.vx, y: 0 }, facing: 0, directive: { kind: 'moveTo', waypoints, urgency: 1 }
    })
    // Quick Burst: standing start (eligible) vs rolling start (not eligible); identical twin without the trait.
    const sprint = (vx: number) => {
        const engine = createMatch({ seed: 1, players: [runner('home:burst', 'home', 30, ['quick-burst'], { x: 20, vx }, [{ x: 95, y: 30 }]), runner('away:twin', 'away', 38, [], { x: 20, vx }, [{ x: 95, y: 38 }])], openPlay: { ball: { x: 100, y: 66 } } })
        const marks: Record<string, Record<string, number>> = { 'home:burst': {}, 'away:twin': {} }
        for (let step = 1; step <= 200; step += 1) {
            engine.step()
            engine.state.players.forEach((player) => {
                const run = player.pos.x - 20
                ;[2, 5, 10, 20, 30].forEach((d) => {
                    if (marks[player.id]![`t${d}m`] === undefined && run >= d) marks[player.id]![`t${d}m`] = r(engine.state.t)
                })
                if (Math.abs(engine.state.t - 1) < 1e-6) marks[player.id]!.gapAt1s = r(run)
                if (Math.abs(engine.state.t - 3) < 1e-6) marks[player.id]!.gapAt3s = r(run)
                marks[player.id]!.vmax = Math.max(marks[player.id]!.vmax ?? 0, r(Math.hypot(player.vel.x, player.vel.y)))
            })
        }
        return { marks, counters: [...engine.state.traitCounters.values()] }
    }
    const standing = sprint(0)
    const rolling = sprint(5)
    console.log('Quick Burst (PAC 80 twins). Standing start = eligible; rolling start at 5 m/s = not eligible.')
    console.table([['standing, trait', standing.marks['home:burst']], ['standing, twin', standing.marks['away:twin']], ['rolling, trait', rolling.marks['home:burst']], ['rolling, twin', rolling.marks['away:twin']]].map(([label, values]) => ({ case: label, ...(values as object) })))
    console.log('counters standing', JSON.stringify(standing.counters), '· rolling', JSON.stringify(rolling.counters))
    // Separation in a chase: the trait player starts a sprint from standing next to a marker without the trait.
    // Repeated stop-start: sprint, stop, sprint again within the cooldown.
    const repeated = createMatch({ seed: 1, players: [runner('home:burst', 'home', 30, ['quick-burst'], { x: 20, vx: 0 }, [{ x: 30, y: 30 }, { x: 30.5, y: 30 }, { x: 45, y: 30 }, { x: 45.5, y: 30 }, { x: 60, y: 30 }])], openPlay: { ball: { x: 100, y: 66 } } })
    for (let step = 0; step < 400; step += 1) repeated.step()
    console.log('stop-start course (3 sprint starts in ~10 s):', JSON.stringify([...repeated.state.traitCounters.values()]))

    // Ball Winner: Monte Carlo of the real attemptTackle, frontal vs from behind.
    const tackleTrials = (traits: string[], behind: boolean, trials: number) => {
        let won = 0
        for (let seed = 1; seed <= trials; seed += 1) {
            const carrier: CorePlayerSetup = { id: 'home:carrier', side: 'home', goalkeeper: false, role: 'MID', slot: { depth: 0.5, lateral: 0.5 }, attributes: { ...attrs, dri: 75, def: 60 }, fit: 1, traits: [], onPitch: true, pos: { x: 50, y: 34 }, facing: 0 }
            const defender: CorePlayerSetup = { id: 'away:def', side: 'away', goalkeeper: false, role: 'DEF', slot: { depth: 0.3, lateral: 0.5 }, attributes: attrs, fit: 1, traits, onPitch: true, pos: { x: behind ? 48.8 : 51.2, y: 34 } }
            const engine = createMatch({ seed, players: [carrier, defender], openPlay: { ball: { x: 50.5, y: 34 }, ownerId: 'home:carrier' } })
            if (attemptTackle(engine.state, engine.player('away:def')!, engine.player('home:carrier')!, engine.config)) won += 1
        }
        return won / trials
    }
    const T = 2000
    console.log(`Ball Winner tackle success (DEF 80 vs DRI 75 carrier), ${T} seeded attempts each`)
    console.table([
        { approach: 'front-on (eligible)', base: r(tackleTrials([], false, T), 3), withTrait: r(tackleTrials(['ball-winner'], false, T), 3) },
        { approach: 'from behind (not eligible)', base: r(tackleTrials([], true, T), 3), withTrait: r(tackleTrials(['ball-winner'], true, T), 3) }
    ])
    const se = (p: number) => r(Math.sqrt((p * (1 - p)) / T), 3)
    console.log('standard error at p≈0.4 with n=2000:', se(0.4))

    // Frequency in real matches: Mekal (with traits) v World, counters per match; paired with traits stripped.
    const world = opponentSide(findOpponent('world'))
    const paired = Array.from({ length: N }, (_, index) => {
        const withTraits = play(mekal, world, 300 + index)
        const without = play(strip(mekal), strip(world), 300 + index)
        return { withTraits, without }
    })
    const totals: Record<string, { opportunities: number; applied: number; successes: number; players: Set<string> }> = {}
    paired.forEach(({ withTraits }) => withTraits.snapshot.playstyles.forEach((counter) => {
        const entry = (totals[counter.playstyle] ??= { opportunities: 0, applied: 0, successes: 0, players: new Set() })
        entry.opportunities += counter.opportunities
        entry.applied += counter.activations
        entry.players.add(counter.playerId)
    }))
    console.log(`Trait counters per match (Mekal v World, both sides, ${N} matches)`)
    console.table(Object.entries(totals).map(([trait, entry]) => ({ trait, players: entry.players.size, opportunitiesPerMatch: r(entry.opportunities / N, 1), appliedPerMatch: r(entry.applied / N, 1) })))
    const linked = paired.flatMap(({ withTraits }) => withTraits.events.filter((event) => event.playstyles.length))
    console.log(`events carrying trait ids: ${r(linked.length / N, 1)} per match (${[...new Set(linked.map((event) => `${event.type}:${event.playstyles.join('+')}`))].join(', ')})`)
    const score = (games: Played[]) => `${r(mean(games.map((game) => game.snapshot.score.home)), 2)}-${r(mean(games.map((game) => game.snapshot.score.away)), 2)}`
    console.log(`paired seeds: with traits ${score(paired.map((pair) => pair.withTraits))} · without ${score(paired.map((pair) => pair.without))}`)
    const allTraits = [...new Set([...mekal.starters, ...world.starters].flatMap((player) => player.playstyles))]
    const implemented = Object.keys(config.traits)
    console.log(`traits present in these XIs: ${allTraits.length} (${allTraits.join(', ')}); with a MatchCore effect: ${allTraits.filter((id) => implemented.includes(id)).join(', ')}`)
}

// --- Section: presentation -----------------------------------------------------------------------------------------
if (section === 'presentation') {
    const fixtures: [string, SimSideInput, SimSideInput][] = [
        ['League mirror', opponentSide(findOpponent('malaysian-league')), opponentSide(findOpponent('malaysian-league'))],
        ['Mekal v World', mekal, opponentSide(findOpponent('world'))]
    ]
    fixtures.forEach(([label, home, away]) => {
        const rows = Array.from({ length: N }, (_, index) => {
            const { events } = play(home, away, 500 + index)
            const result: Record<string, string | number> = { seed: 500 + index }
            ;(['key', 'extended'] as HighlightMode[]).forEach((mode) => {
                const windows: HighlightWindow[] = [{ start: 0, end: 5, eventIds: [], reason: 'Kick-off', key: true }]
                events.forEach((event, position) => {
                    const trigger = triggerFor(event, events.slice(Math.max(0, position - 80), position + 1), mode)
                    if (trigger) addWindow(windows, trigger, windows.at(-1)?.end ?? 0)
                })
                const shown = windows.reduce((sum, window) => sum + (window.end - window.start), 0)
                const ordinary = (5400 - shown) / ORDINARY_RATE[mode]
                result[`${mode} windows`] = windows.length
                result[`${mode} highlight s`] = r(shown, 0)
                result[`${mode} total min`] = r((shown + ordinary) / 60, 1)
                if (mode === 'extended') {
                    const reasons: Record<string, number> = {}
                    windows.forEach((window) => (reasons[window.reason] = (reasons[window.reason] ?? 0) + 1))
                    result.reasons = Object.entries(reasons).map(([reason, count]) => `${reason}:${count}`).join(' ')
                }
            })
            result['full match min'] = r(5400 / ORDINARY_RATE.full / 60, 1)
            return result
        })
        console.log(label)
        console.table(rows)
    })
}

// --- Section: experiments (overrides passed to LiveMatch only; production config untouched) ----------------------
if (section === 'experiments') {
    const calmer: ConfigOverrides = { decisions: { carrierInterval: [0.6, 1.0], receiveSettle: 0.6, dribbleCommit: [1.0, 1.6] } }
    const realAccuracy: ConfigOverrides = { attributes: { outfield: { shotError: [0.3, 0.14] } } }
    const variants: [string, ConfigOverrides][] = [
        ['baseline', {}],
        ['calmer decisions', calmer],
        ['real-world shot accuracy', realAccuracy],
        ['both', { decisions: calmer.decisions, attributes: realAccuracy.attributes }]
    ]
    const fixtures: [string, SimSideInput, SimSideInput][] = [
        ['League mirror', opponentSide(findOpponent('malaysian-league')), opponentSide(findOpponent('malaysian-league'))],
        ['Mekal v World', mekal, opponentSide(findOpponent('world'))]
    ]
    const rows = variants.flatMap(([name, overrides]) => fixtures.map(([label, home, away]) => {
        const games = Array.from({ length: N }, (_, index) => play(home, away, 700 + index, false, overrides))
        const teams = games.map((game) => computeStats(game.events, game.snapshot, game.match.roster).teams)
        const shots = mean(teams.map((team) => team.home.shots + team.away.shots))
        const onTarget = mean(teams.map((team) => team.home.shotsOnTarget + team.away.shotsOnTarget))
        const xg = mean(games.map((game) => shotsOf(game.events).reduce((sum, shot) => sum + (shot.chance ?? 0), 0)))
        return {
            variant: name, fixture: label,
            score: `${r(mean(games.map((game) => game.snapshot.score.home)), 1)}-${r(mean(games.map((game) => game.snapshot.score.away)), 1)}`,
            goals: r(mean(games.map((game) => game.snapshot.score.home + game.snapshot.score.away)), 1), xG: r(xg, 1),
            shots: r(shots, 1), onTargetPct: r((onTarget / shots) * 100, 0),
            passes: r(mean(teams.map((team) => team.home.passes + team.away.passes)), 0),
            tackles: r(mean(teams.map((team) => team.home.tackles + team.away.tackles)), 0),
            shotShareHome: r(mean(teams.map((team) => team.home.shots / Math.max(1, team.home.shots + team.away.shots))) * 100, 0)
        }
    }))
    console.log(`${N} seeds per cell`)
    console.table(rows)
}

// --- Section: attribution (which attribute gives World XI its edge: cap one at 75 at a time) ----------------------
if (section === 'attribution') {
    const world = opponentSide(findOpponent('world'))
    const cap = (key: 'pac' | 'sho' | 'pas' | 'dri' | 'def' | 'phy' | 'gk'): SimSideInput => ({
        ...world,
        starters: world.starters.map((player) => {
            const keeper = player.slotPosition === 'GK'
            if (key === 'gk') return keeper ? { ...player, attributes: Object.fromEntries(Object.entries(player.attributes).map(([k, v]) => [k, Math.min(75, v)])) as typeof player.attributes } : player
            return keeper ? player : { ...player, attributes: { ...player.attributes, [key]: Math.min(75, player.attributes[key]) } }
        })
    })
    const variants: [string, SimSideInput][] = [['World as is', world], ...(['pac', 'sho', 'pas', 'dri', 'def', 'phy', 'gk'] as const).map((key): [string, SimSideInput] => [`World ${key.toUpperCase()} ≤ 75`, cap(key)])]
    const rows = variants.map(([label, side]) => {
        const games = Array.from({ length: N }, (_, index) => play(mekal, side, 900 + index))
        const teams = games.map((game) => computeStats(game.events, game.snapshot, game.match.roster).teams)
        return {
            variant: label,
            score: `${r(mean(games.map((game) => game.snapshot.score.home)), 1)}-${r(mean(games.map((game) => game.snapshot.score.away)), 1)}`,
            shots: `${r(mean(teams.map((team) => team.home.shots)), 1)}/${r(mean(teams.map((team) => team.away.shots)), 1)}`,
            worldConversion: r((mean(games.map((game) => game.snapshot.score.away)) / Math.max(1, mean(teams.map((team) => team.away.shots)))) * 100, 0),
            mekalPossession: r(mean(teams.map((team) => team.home.possession)), 0)
        }
    })
    console.log(`Mekal v World, ${N} seeds per row`)
    console.table(rows)
}

// --- Section: blowout (Mekal ≈75 v Amateur; step-level sequence tracking) ----------------------------------------
type Side = 'home' | 'away'
const blowout = (home: SimSideInput, away: SimSideInput, seed: number, overrides: ConfigOverrides = {}) => {
    const match = new LiveMatch({ home, away, seed, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: [] }, overrides)
    const state = match.core.state
    const events: MatchEvent[] = []
    const m = {
        goalTransitions: 0,
        saves: { caught: 0, spill: 0 },
        spillNext: { attacker: 0, defender: 0, keeper: 0, out: 0 } as Record<string, number>,
        spillToShot: [] as number[],
        boxLoose: { attacker: 0, defender: 0 } as Record<string, number>,
        clearances: 0,
        clearanceKeptBy: { attacker: 0, defender: 0 } as Record<string, number>,
        spells: [] as number[],
        maxSpell: 0,
        weakThirdSeconds: 0,
        weakBoxSeconds: 0,
        weakRegainsOwnThird: 0,
        weakEscapes: 0,
        weakLostOwnThird: 0,
        keeperCatchToLoss: [] as number[],
        goalSide: { home: [0, 0], away: [0, 0] } as Record<Side, number[]>,
        roles: { home: {} as Record<string, number>, away: {} as Record<string, number> }
    }
    let lifecycle = state.lifecycle
    let pendingSpill: { t: number; side: Side } | null = null
    let looseInBox: Side | null = null
    let clearanceBy: Side | null = null
    let clearanceT = -1
    let lastSpill: { t: number; side: Side } | null = null
    let spellSide: Side | null = null
    let spellShots = 0
    let regain: { t: number; escaped: boolean } | null = null
    let keeperHold: { side: Side; t: number } | null = null
    let lastOwnerSide: Side | null = null
    const progressFor = (side: Side, x: number) => (state.teams[side].attackDir > 0 ? x : 105 - x)
    while (!match.isFinished) {
        const chunk = match.advance(match.time + 0.025)
        events.push(...chunk.events)
        if (lifecycle !== 'goal' && state.lifecycle === 'goal') m.goalTransitions += 1
        lifecycle = state.lifecycle
        const owner = state.ball.status === 'controlled' ? state.players.find((p) => p.id === state.ball.ownerId) : undefined
        const ownerSide: Side | null = owner?.side ?? null
        for (const event of chunk.events) {
            if (event.type === 'save') {
                if (event.outcome === 'caught') {
                    m.saves.caught += 1
                    keeperHold = { side: event.side!, t: event.t }
                } else {
                    m.saves.spill += 1
                    pendingSpill = { t: event.t, side: event.side! }
                    lastSpill = { t: event.t, side: event.side! }
                }
            }
            if (event.type === 'shot') {
                if (lastSpill && event.side !== lastSpill.side && event.t - lastSpill.t < 10) {
                    m.spillToShot.push(event.t - lastSpill.t)
                    lastSpill = null
                }
                if (spellSide === event.side) spellShots += 1
                else {
                    if (spellShots) m.spells.push(spellShots)
                    spellSide = event.side as Side
                    spellShots = 1
                }
            }
        }
        // A shooting spell ends when the defending side carries the ball into the attackers' half.
        if (spellSide && ownerSide && ownerSide !== spellSide && progressFor(ownerSide, state.ball.pos.x) > 52.5) {
            m.spells.push(spellShots)
            spellSide = null
            spellShots = 0
        }
        if (pendingSpill) {
            if (state.lifecycle !== 'open_play') {
                m.spillNext.out! += 1
                pendingSpill = null
            } else if (owner) {
                const key = owner.goalkeeper ? 'keeper' : owner.side === pendingSpill.side ? 'defender' : 'attacker'
                m.spillNext[key]! += 1
                pendingSpill = null
            }
        }
        // Loose balls inside a penalty area: who collects them ("attacker" = the side attacking that box).
        const boxOf = (['home', 'away'] as Side[]).find((side) => progressFor(side, state.ball.pos.x) < 16.5 && Math.abs(state.ball.pos.y - 34) < 20.2) ?? null
        if (!ownerSide && state.lifecycle === 'open_play' && boxOf && state.ball.action?.kind !== 'shot') looseInBox = boxOf
        if (looseInBox && ownerSide) {
            m.boxLoose[ownerSide === looseInBox ? 'defender' : 'attacker']! += 1
            looseInBox = null
        }
        if (looseInBox && state.lifecycle !== 'open_play') looseInBox = null
        if (state.ball.action?.kind === 'clearance' && state.lifecycle === 'open_play' && state.ball.action.t !== clearanceT) {
            clearanceT = state.ball.action.t
            m.clearances += 1
            clearanceBy = state.ball.action.side
        }
        if (clearanceBy && (ownerSide || state.lifecycle !== 'open_play')) {
            m.clearanceKeptBy[!ownerSide ? 'out' : ownerSide === clearanceBy ? 'defender' : 'attacker'] = (m.clearanceKeptBy[!ownerSide ? 'out' : ownerSide === clearanceBy ? 'defender' : 'attacker'] ?? 0) + 1
            clearanceBy = null
        }
        // Weaker side (away): time pinned back, and what happens after regaining the ball in its own third.
        if (state.lifecycle === 'open_play') {
            const p = progressFor('away', state.ball.pos.x)
            if (p < 35) m.weakThirdSeconds += 0.05
            if (p < 16.5 && Math.abs(state.ball.pos.y - 34) < 20.2) m.weakBoxSeconds += 0.05
        }
        if (ownerSide === 'away' && lastOwnerSide !== 'away' && progressFor('away', state.ball.pos.x) < 35) {
            m.weakRegainsOwnThird += 1
            regain = { t: state.t, escaped: false }
        }
        if (regain && ownerSide === 'away' && progressFor('away', state.ball.pos.x) > 52.5) regain.escaped = true
        if (regain && ownerSide === 'home') {
            if (regain.escaped) m.weakEscapes += 1
            else m.weakLostOwnThird += 1
            regain = null
        }
        if (keeperHold && ownerSide && ownerSide !== keeperHold.side) {
            m.keeperCatchToLoss.push(state.t - keeperHold.t)
            keeperHold = null
        }
        if (ownerSide) lastOwnerSide = ownerSide
        // Defensive shape while defending the own half.
        if (ownerSide && state.lifecycle === 'open_play') {
            const defending: Side = ownerSide === 'home' ? 'away' : 'home'
            if (progressFor(defending, state.ball.pos.x) < 52.5) {
                state.players.filter((p) => p.onPitch && p.side === defending && p.role === 'DEF').forEach((p) => {
                    m.goalSide[defending]![1]! += 1
                    if (progressFor(defending, p.pos.x) < progressFor(defending, state.ball.pos.x)) m.goalSide[defending]![0]! += 1
                })
                state.players.filter((p) => p.onPitch && p.side === defending).forEach((p) => {
                    const role = state.assignments.get(p.id)?.role ?? 'none'
                    m.roles[defending][role] = (m.roles[defending][role] ?? 0) + 1
                })
            }
        }
        if (match.isAtHalfTime) match.resumeSecondHalf()
    }
    if (spellShots) m.spells.push(spellShots)
    m.maxSpell = Math.max(0, ...m.spells)
    const snapshot = match.snapshot()
    const stats = computeStats(events, snapshot, match.roster).teams
    const goalEvents = events.filter((e) => e.type === 'goal')
    const duplicateGoals = goalEvents.filter((g, i) => goalEvents.findIndex((o) => o.t === g.t && o.side === g.side) !== i).length
    const integrity = goalEvents.length === snapshot.score.home + snapshot.score.away && stats.home.goals === snapshot.score.home && stats.away.goals === snapshot.score.away && m.goalTransitions === goalEvents.length && duplicateGoals === 0
    const goalsByRoute: Record<string, number> = {}
    goalEvents.forEach((g) => (goalsByRoute[g.route ?? '?'] = (goalsByRoute[g.route ?? '?'] ?? 0) + 1))
    return { m, snapshot, events, stats, integrity, goalsByRoute }
}

if (section === 'blowout') {
    const amateur = opponentSide(findOpponent('amateur'))
    console.log(`Mekal test XI slot OVR ${sideOvr(mekal)} v Amateur XI slot OVR ${sideOvr(amateur)}; ${N} seeds`)
    const runs = Array.from({ length: N }, (_, i) => blowout(mekal, amateur, 1100 + i))
    console.table(runs.map((run, i) => ({
        seed: 1100 + i,
        score: `${run.snapshot.score.home}-${run.snapshot.score.away}`,
        integrityOK: run.integrity,
        shots: `${run.stats.home.shots}/${run.stats.away.shots}`,
        caught: run.m.saves.caught,
        parried: run.m.saves.spill,
        parryNext: Object.entries(run.m.spillNext).map(([k, v]) => `${k[0]}${v}`).join(' '),
        boxLoose: `${run.m.boxLoose.attacker}A/${run.m.boxLoose.defender}D`,
        clearances: run.m.clearances,
        clearedTo: `${run.m.clearanceKeptBy.attacker}A/${run.m.clearanceKeptBy.defender}D/${run.m.clearanceKeptBy.out ?? 0}out`,
        maxSpell: run.m.maxSpell,
        routes: Object.entries(run.goalsByRoute).map(([k, v]) => `${k}:${v}`).join(' ')
    })))
    const all = runs.map((run) => run.m)
    const spells = all.flatMap((m) => m.spells)
    const parries = all.reduce((a, m) => a + m.saves.spill, 0)
    console.log(`shooting spells: ${spells.length}, mean shots/spell ${r(mean(spells))}, spells with ≥3 shots ${r((spells.filter((s) => s >= 3).length / spells.length) * 100, 1)}%, ≥5 shots: ${spells.filter((s) => s >= 5).length}`)
    console.log(`parry → attacker shot within 10 s: ${all.reduce((a, m) => a + m.spillToShot.length, 0)} of ${parries} parries; median gap ${r(median(all.flatMap((m) => m.spillToShot)), 1)} s`)
    console.log(`Amateur pinned: own third ${r(mean(all.map((m) => m.weakThirdSeconds / 60)), 1)} min, own box ${r(mean(all.map((m) => m.weakBoxSeconds / 60)), 1)} min of open play per match`)
    const escapes = all.reduce((a, m) => a + m.weakEscapes, 0)
    const lost = all.reduce((a, m) => a + m.weakLostOwnThird, 0)
    console.log(`Amateur regains in own third: ${r(mean(all.map((m) => m.weakRegainsOwnThird)), 0)} per match → crossed halfway before losing it: ${r((escapes / Math.max(1, escapes + lost)) * 100, 1)}%`)
    console.log(`after a keeper catch, possession lost after median ${r(median(all.flatMap((m) => m.keeperCatchToLoss)), 1)} s (n=${all.flatMap((m) => m.keeperCatchToLoss).length})`)
    ;(['away', 'home'] as Side[]).forEach((side) => {
        const g = all.reduce((acc, m) => [acc[0]! + m.goalSide[side]![0]!, acc[1]! + m.goalSide[side]![1]!], [0, 0])
        const roles: Record<string, number> = {}
        all.forEach((m) => Object.entries(m.roles[side]).forEach(([k, v]) => (roles[k] = (roles[k] ?? 0) + v)))
        const total = Object.values(roles).reduce((a, b) => a + b, 0)
        console.log(`${side === 'away' ? 'Amateur' : 'Mekal'} defending own half: defenders goal-side of ball ${r((g[0]! / Math.max(1, g[1]!)) * 100, 1)}% · roles % ${Object.entries(roles).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${r((v / total) * 100, 1)}`).join(', ')}`)
    })
    const tackles = (side: Side) => runs.reduce((a, run) => a + run.events.filter((e) => e.type === 'tackle' && e.side === side).length, 0)
    const beaten = (side: Side) => runs.reduce((a, run) => a + run.events.filter((e) => e.type === 'dribble' && e.side !== side).length, 0)
    console.log(`duels won when defending: Mekal ${r((tackles('home') / (tackles('home') + beaten('home'))) * 100, 0)}% · Amateur ${r((tackles('away') / (tackles('away') + beaten('away'))) * 100, 0)}% · interceptions Mekal ${r(mean(runs.map((run) => run.stats.home.interceptions)), 0)} / Amateur ${r(mean(runs.map((run) => run.stats.away.interceptions)), 0)} · Amateur pass completion ${r(mean(runs.map((run) => (run.stats.away.passesCompleted / Math.max(1, run.stats.away.passes)) * 100)), 0)}%`)
    // Instant mode drives the same worker in 600 s chunks: compare with step-by-step for one seed.
    const chunked = new LiveMatch({ home: mekal, away: amateur, seed: 1100, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: [] })
    while (!chunked.isFinished) {
        chunked.advance(chunked.time + 600)
        if (chunked.isAtHalfTime) chunked.resumeSecondHalf()
    }
    console.log(`instant-mode path (600 s chunks) seed 1100: ${chunked.snapshot().score.home}-${chunked.snapshot().score.away} · stepped: ${runs[0]!.snapshot.score.home}-${runs[0]!.snapshot.score.away}`)
}

// --- Section: scaling (minimum competency and compressed scaling, as overrides only) -----------------------------
if (section === 'scaling') {
    const config = resolveConfig()
    const base = config.attributes.outfield
    const at = (range: readonly number[], skill: number) => range[0]! + (range[1]! - range[0]!) * skill
    const squeeze = (range: readonly number[], factor: number): [number, number] => {
        const mid = at(range, 0.51)
        return [mid - (mid - range[0]!) * factor, mid + (range[1]! - mid) * factor]
    }
    // Floor: the low end of each decision/technique range becomes its value at rating 60 (skill 0.34). Physical ranges unchanged.
    const technique = ['firstTouch', 'pressResistance', 'passError', 'shotError', 'tackle', 'intercept', 'reaction', 'markingDistance', 'vision', 'passRange', 'shotConfidence'] as const
    const floored = Object.fromEntries(technique.map((key) => [key, [at(base[key], 0.34), base[key][1]]]))
    // Compressed: technique ranges halved around their rating-70 value; physical ranges reduced by a quarter; keepers halved.
    const physical = ['topSpeed', 'acceleration', 'staminaDrain', 'strength', 'jumpReach']
    const compressed = Object.fromEntries(Object.entries(base).map(([key, value]) => [key, squeeze(value, physical.includes(key) ? 0.75 : 0.5)]))
    const keeperCompressed = Object.fromEntries(Object.entries(config.attributes.goalkeeper).filter(([key]) => key !== 'fixed').map(([key, value]) => [key, squeeze(value as number[], 0.5)]))
    const only = process.argv[4]
    const allVariants: [string, ConfigOverrides][] = [
        ['baseline', {}],
        ['competency floor', { attributes: { outfield: floored as never } }],
        ['extra compression (on top of config scaling)', { attributes: { outfield: compressed as never, goalkeeper: keeperCompressed as never } }],
        ['keeper handling 0.55–0.90', { attributes: { goalkeeper: { handling: [0.55, 0.9] } } }],
        ['tackle commitment not gated by own rating (threshold 0.2)', { decisions: { contests: { tackleThreshold: 0.2 } } }],
        ['option availability floor (long passes for all, earlier clearances)', { attributes: { outfield: { passRange: [45, 55] } }, decisions: { clearance: { minPressure: 0.2, ownZone: 35 } } }]
    ]
    const variants = only ? allVariants.filter(([name]) => name.startsWith(only)) : allVariants
    const fixtures: [string, SimSideInput, SimSideInput][] = [
        ['Mekal v Amateur', mekal, opponentSide(findOpponent('amateur'))],
        ['Mekal v World', mekal, opponentSide(findOpponent('world'))],
        ['League mirror', opponentSide(findOpponent('malaysian-league')), opponentSide(findOpponent('malaysian-league'))]
    ]
    const rows = variants.flatMap(([name, overrides]) => fixtures.map(([label, home, away]) => {
        const games = Array.from({ length: N }, (_, index) => play(home, away, 1300 + index, false, overrides))
        const teams = games.map((game) => computeStats(game.events, game.snapshot, game.match.roster).teams)
        return {
            variant: name,
            fixture: label,
            score: `${r(mean(games.map((g) => g.snapshot.score.home)), 1)}-${r(mean(games.map((g) => g.snapshot.score.away)), 1)}`,
            maxMargin: Math.max(...games.map((g) => Math.abs(g.snapshot.score.home - g.snapshot.score.away))),
            shots: `${r(mean(teams.map((t) => t.home.shots)), 0)}/${r(mean(teams.map((t) => t.away.shots)), 0)}`,
            reboundGoals: r(mean(games.map((g) => g.events.filter((e) => e.type === 'goal' && e.route === 'rebound').length)), 1),
            possHome: r(mean(teams.map((t) => t.home.possession)), 0)
        }
    }))
    console.log(`${N} seeds per cell (overrides passed to LiveMatch only)`)
    console.table(rows)
}

// --- Section: traitsamp (does the trait set amplify the blowout?) -----------------------------------------------
if (section === 'traitsamp') {
    const amateur = opponentSide(findOpponent('amateur'))
    const variants: [string, SimSideInput, SimSideInput][] = [['both with traits', mekal, amateur], ['no traits', strip(mekal), strip(amateur)]]
    const rows = variants.map(([label, home, away]) => {
        const games = Array.from({ length: N }, (_, index) => play(home, away, 1500 + index))
        return { variant: label, mean: `${r(mean(games.map((g) => g.snapshot.score.home)), 1)}-${r(mean(games.map((g) => g.snapshot.score.away)), 1)}`, scores: games.map((g) => `${g.snapshot.score.home}-${g.snapshot.score.away}`).join(' ') }
    })
    console.log(`Mekal v Amateur, paired seeds 1500+, ${N} each`)
    console.table(rows)
}
