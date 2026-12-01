import { writeFileSync, mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { findFormation } from '../src/data/formations.ts'
import type { Player, PlayerRow, Position } from '../src/types/player.ts'
import { computeOverall, normalizeAttributes, positionGroup } from '../src/utils/playerRating.ts'
import { evaluateLineup } from '../src/utils/squadAnalysis.ts'
import { autoPickLineup } from '../src/utils/squadSelection.ts'
import { buildMekalSide } from '../src/simulation/adapters/squadAdapter.ts'
import { findOpponent, OPPONENTS, opponentSide } from '../src/simulation/opponents/index.ts'
import { LiveMatch } from '../src/simulation/live/liveMatch.ts'
import { computeStats } from '../src/simulation/live/stats.ts'
import type { MatchEvent, MatchSnapshot } from '../src/simulation/live/types.ts'
import { presetTactics } from '../src/simulation/tactics.ts'
import type { SimSideInput } from '../src/simulation/types.ts'

interface Scenario {
    id: string
    label: string
    home: SimSideInput
    away: SimSideInput
}

interface MatchSummary {
    seed: number
    home: number
    away: number
    shots: [number, number]
    onTarget: [number, number]
    possession: number
    fouls: number
    cards: number
    durationMs: number
    activations: Record<string, number>
    linked: Record<string, number>
}

const summarise = (scenario: Scenario, seed: number): MatchSummary => {
    const started = performance.now()
    const match = new LiveMatch({ home: scenario.home, away: scenario.away, seed, tactics: { home: presetTactics('balanced'), away: presetTactics('balanced') }, manual: [] })
    const events: MatchEvent[] = []
    let snapshot: MatchSnapshot = match.snapshot()
    while (!match.isFinished) {
        const chunk = match.advance(match.time + 60)
        events.push(...chunk.events)
        snapshot = chunk.snapshot
        if (match.isAtHalfTime) match.resumeSecondHalf()
    }
    const stats = computeStats(events, snapshot, match.roster)
    const activations: Record<string, number> = {}
    snapshot.playstyles.forEach(({ playstyle, activations: count }) => { activations[playstyle] = (activations[playstyle] ?? 0) + count })
    const linked: Record<string, number> = {}
    events.forEach((event) => event.playstyles.forEach((id) => { linked[`${id}:${event.type}`] = (linked[`${id}:${event.type}`] ?? 0) + 1 }))
    const { home, away } = stats.teams
    return {
        seed,
        home: snapshot.score.home,
        away: snapshot.score.away,
        shots: [home.shots, away.shots],
        onTarget: [home.shotsOnTarget, away.shotsOnTarget],
        possession: home.possession,
        fouls: home.fouls + away.fouls,
        cards: home.yellowCards + away.yellowCards + home.redCards + away.redCards,
        durationMs: Math.round(performance.now() - started),
        activations,
        linked
    }
}

if (!isMainThread) {
    const { scenarios, jobs } = workerData as { scenarios: Scenario[]; jobs: [number, number][] }
    jobs.forEach(([scenarioIndex, seed]) => parentPort!.postMessage({ scenarioIndex, summary: summarise(scenarios[scenarioIndex]!, seed) }))
} else {
    const { values } = parseArgs({ options: { matches: { type: 'string', default: '1000' }, workers: { type: 'string' }, out: { type: 'string', default: 'reports/simulation-balance' } } })
    const matches = Number(values.matches)
    const workers = Number(values.workers ?? Math.max(1, availableParallelism() - 1))

    process.loadEnvFile('.env')
    const url = process.env.VITE_SUPABASE_URL
    const key = process.env.VITE_SUPABASE_ANON_KEY
    if (!url || !key) throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required')
    const response = await fetch(`${url}/rest/v1/players?select=*`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
    if (!response.ok) throw new Error(`Could not load players (${response.status})`)
    const rows = (await response.json()) as PlayerRow[]
    const roster: Player[] = rows.map((row) => {
        const position = row.position as Position
        const attributes = normalizeAttributes(row)
        return {
            id: row.id, slug: row.slug, name: row.name, nickname: null, shirtNumber: row.shirt_number, position, positionGroup: positionGroup(position), nationality: 'MY', avatarUrl: null,
            attributes, overall: computeOverall(position, attributes), rarity: row.rarity, preferredFoot: row.preferred_foot, playstyle: null, traits: (row.traits ?? []) as Player['traits'], stateOfOrigin: null,
            profile: { fullName: null, secondaryPositions: (row.secondary_positions ?? []) as Position[], heightCm: row.height_cm, joinedYear: null, favouriteClub: null, favouritePlayer: null, quote: null },
            milestones: { apps: 0, goals: 0, assists: 0, motm: 0 }, status: 'approved'
        }
    })

    const formation = findFormation('4-3-3')
    const lineup = autoPickLineup(formation, roster)
    const entries = evaluateLineup(formation, lineup, new Map(roster.map((player) => [player.id, player])))
    const mekal = buildMekalSide({ formation, entries, bench: [], captainId: null })
    const stripped = (side: SimSideInput, name: string): SimSideInput => ({ ...side, name, starters: side.starters.map((player) => ({ ...player, playstyles: [] })) })
    const elite = opponentSide(findOpponent('european-elite'))
    const league = opponentSide(findOpponent('malaysian-league'))

    const scenarios: Scenario[] = [
        ...OPPONENTS.map((opponent) => ({ id: `mekal-vs-${opponent.id}`, label: `Mekal XI vs ${opponent.name}`, home: mekal, away: opponentSide(opponent) })),
        { id: 'mirror-league', label: 'Malaysian League XI vs itself', home: league, away: { ...league, name: 'Malaysian League XI (B)' } },
        { id: 'playstyles-on-vs-off', label: 'European Elite XI with playstyles vs without', home: elite, away: stripped(elite, 'European Elite XI (no playstyles)') }
    ]

    console.log(`Roster: ${roster.length} players, ${entries.filter((entry) => entry.player).length} Mekalistas in the XI, ${mekal.starters.filter((player) => player.guest).length} guests`)
    console.log(`${scenarios.length} scenarios × ${matches} matches on ${workers} workers`)

    const jobs = scenarios.flatMap((_, scenarioIndex) => Array.from({ length: matches }, (_, index) => [scenarioIndex, 1000 + index] as [number, number]))
    const results: MatchSummary[][] = scenarios.map(() => [])
    const started = Date.now()
    let done = 0
    await Promise.all(Array.from({ length: workers }, (_, workerIndex) => new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { scenarios, jobs: jobs.filter((_, index) => index % workers === workerIndex) }, execArgv: process.execArgv })
        worker.on('message', ({ scenarioIndex, summary }: { scenarioIndex: number; summary: MatchSummary }) => {
            results[scenarioIndex]!.push(summary)
            done += 1
            if (done % 250 === 0) console.log(`  ${done}/${jobs.length} (${Math.round((Date.now() - started) / 1000)}s)`)
        })
        worker.on('error', reject)
        worker.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Worker exited with ${code}`))))
    })))

    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)
    const pct = (value: number) => `${(value * 100).toFixed(1)}%`
    const report = scenarios.map((scenario, index) => {
        const list = results[index]!
        const wins = list.filter((match) => match.home > match.away).length / list.length
        const draws = list.filter((match) => match.home === match.away).length / list.length
        const perMatch = (field: 'activations' | 'linked') => {
            const totals: Record<string, number> = {}
            list.forEach((match) => Object.entries(match[field]).forEach(([id, count]) => { totals[id] = (totals[id] ?? 0) + count }))
            return Object.fromEntries(Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([id, count]) => [id, Math.round((count / list.length) * 100) / 100]))
        }
        return {
            id: scenario.id,
            label: scenario.label,
            matches: list.length,
            homeWin: wins,
            draw: draws,
            awayWin: 1 - wins - draws,
            goals: [mean(list.map((match) => match.home)), mean(list.map((match) => match.away))],
            shots: [mean(list.map((match) => match.shots[0])), mean(list.map((match) => match.shots[1]))],
            onTarget: [mean(list.map((match) => match.onTarget[0])), mean(list.map((match) => match.onTarget[1]))],
            homePossession: mean(list.map((match) => match.possession)),
            fouls: mean(list.map((match) => match.fouls)),
            cards: mean(list.map((match) => match.cards)),
            durationMs: { mean: mean(list.map((match) => match.durationMs)), max: Math.max(...list.map((match) => match.durationMs)) },
            activationsPerMatch: perMatch('activations'),
            linkedEventsPerMatch: perMatch('linked')
        }
    })

    mkdirSync('reports', { recursive: true })
    writeFileSync(`${values.out}.json`, JSON.stringify({ generatedAt: new Date().toISOString(), matchesPerScenario: matches, mekalXi: mekal.starters.map(({ name, slotPosition, guest }) => ({ name, slotPosition, guest })), scenarios: report }, null, 2))
    console.log(`\nDone in ${Math.round((Date.now() - started) / 1000)}s`)
    report.forEach((row) => console.log(`${row.label.padEnd(48)} W ${pct(row.homeWin)} D ${pct(row.draw)} L ${pct(row.awayWin)} | goals ${row.goals.map((value) => value.toFixed(2)).join('-')} | shots ${row.shots.map((value) => value.toFixed(1)).join('-')} | poss ${row.homePossession.toFixed(0)}% | ${row.durationMs.mean.toFixed(0)}ms`))
}
