import type { Position } from '../../types/player.js'
import { positionGroup } from '../../utils/playerRating.js'
import type { Side } from '../types.js'
import type { MatchEvent, MatchSnapshot, RosterEntry } from './types.js'

export interface TeamStats {
    goals: number
    shots: number
    shotsOnTarget: number
    saves: number
    possession: number
    passes: number
    passesCompleted: number
    tackles: number
    interceptions: number
    fouls: number
    yellowCards: number
    redCards: number
    corners: number
}

export interface PlayerStats {
    id: string
    side: Side
    name: string
    number: number
    position: Position
    minutes: number
    goals: number
    assists: number
    shots: number
    shotsOnTarget: number
    keyPasses: number
    passes: number
    passesCompleted: number
    dribbles: number
    tackles: number
    interceptions: number
    blocks: number
    possessionLost: number
    fouls: number
    yellow: number
    red: boolean
    saves: number
    conceded: number
    playstyleMoments: number
    rating: number
}

const emptyTeam = (): TeamStats => ({ goals: 0, shots: 0, shotsOnTarget: 0, saves: 0, possession: 50, passes: 0, passesCompleted: 0, tackles: 0, interceptions: 0, fouls: 0, yellowCards: 0, redCards: 0, corners: 0 })

const other = (side: Side): Side => (side === 'home' ? 'away' : 'home')

const isShot = (event: MatchEvent) => event.type === 'shot' || event.type === 'penalty' || (event.type === 'free_kick' && event.outcome === 'direct')

// Every number here is counted from canonical events, never estimated.
export const computeStats = (events: readonly MatchEvent[], snapshot: MatchSnapshot, roster: readonly RosterEntry[]) => {
    const teams: Record<Side, TeamStats> = { home: emptyTeam(), away: emptyTeam() }
    const live = new Map(snapshot.players.map((player) => [player.id, player]))
    const players = new Map<string, PlayerStats>(roster.map((entry) => [entry.id, {
        id: entry.id, side: entry.side, name: entry.name, number: entry.number, position: live.get(entry.id)?.slot ?? entry.position, minutes: live.get(entry.id)?.minutes ?? 0,
        goals: 0, assists: 0, shots: 0, shotsOnTarget: 0, keyPasses: 0, passes: 0, passesCompleted: 0, dribbles: 0, tackles: 0, interceptions: 0, blocks: 0,
        possessionLost: 0, fouls: 0, yellow: 0, red: false, saves: 0, conceded: 0, playstyleMoments: 0, rating: 6
    }]))
    const of = (id: string | null) => (id ? players.get(id) : undefined)
    let lastCompleted: MatchEvent | null = null

    events.forEach((event) => {
        const side = event.side
        if (event.playstyles.length) {
            const owner = of(event.playerId)
            if (owner) owner.playstyleMoments += 1
        }
        if (isShot(event) && side) {
            teams[side].shots += 1
            const shooter = of(event.playerId)
            if (shooter) shooter.shots += 1
            if (lastCompleted && lastCompleted.side === side && lastCompleted.playerId === event.playerId && event.t - lastCompleted.t < 8) {
                const creator = of(lastCompleted.secondaryId)
                if (creator) creator.keyPasses += 1
            }
        }
        switch (event.type) {
            case 'pass':
                if (side) teams[side].passes += 1
                if (of(event.playerId)) of(event.playerId)!.passes += 1
                break
            case 'pass_completed':
                if (side) teams[side].passesCompleted += 1
                if (of(event.secondaryId)) of(event.secondaryId)!.passesCompleted += 1
                lastCompleted = event
                break
            case 'goal':
                if (!side) break
                teams[side].goals += 1
                teams[side].shotsOnTarget += 1
                if (of(event.playerId)) {
                    of(event.playerId)!.goals += 1
                    of(event.playerId)!.shotsOnTarget += 1
                }
                if (of(event.secondaryId)) of(event.secondaryId)!.assists += 1
                players.forEach((player) => {
                    if (player.side === other(side) && live.get(player.id)?.onPitch !== false && minutesAt(player.id, event, events, snapshot)) player.conceded += 1
                })
                break
            case 'save':
                if (!side) break
                teams[side].saves += 1
                teams[other(side)].shotsOnTarget += 1
                if (of(event.playerId)) of(event.playerId)!.saves += 1
                if (of(event.secondaryId)) of(event.secondaryId)!.shotsOnTarget += 1
                break
            case 'penalty':
                if (side && event.outcome?.startsWith('save')) {
                    teams[side].shotsOnTarget += 1
                    teams[other(side)].saves += 1
                    if (of(event.secondaryId)) of(event.secondaryId)!.saves += 1
                }
                break
            case 'tackle':
                if (side) teams[side].tackles += 1
                if (of(event.playerId)) of(event.playerId)!.tackles += 1
                if (of(event.secondaryId)) of(event.secondaryId)!.possessionLost += 1
                break
            case 'interception':
                if (side) teams[side].interceptions += 1
                if (of(event.playerId)) of(event.playerId)!.interceptions += 1
                if (of(event.secondaryId)) of(event.secondaryId)!.possessionLost += 1
                break
            case 'possession_change':
                if (event.outcome !== 'loose_ball' && of(event.secondaryId)) of(event.secondaryId)!.possessionLost += 1
                break
            case 'blocked':
                if (of(event.playerId)) of(event.playerId)!.blocks += 1
                break
            case 'dribble':
                if (of(event.playerId)) of(event.playerId)!.dribbles += 1
                break
            case 'foul':
                if (side) teams[side].fouls += 1
                if (of(event.playerId)) of(event.playerId)!.fouls += 1
                break
            case 'yellow_card':
                if (side) teams[side].yellowCards += 1
                if (of(event.playerId)) of(event.playerId)!.yellow += 1
                break
            case 'red_card':
                if (side) teams[side].redCards += 1
                if (of(event.playerId)) of(event.playerId)!.red = true
                break
            case 'corner':
                if (side) teams[side].corners += 1
                break
        }
    })

    teams.home.possession = snapshot.possession.home
    teams.away.possession = snapshot.possession.away
    const result = { home: Math.sign(snapshot.score.home - snapshot.score.away), away: Math.sign(snapshot.score.away - snapshot.score.home) }
    players.forEach((player) => (player.rating = rate(player, result[player.side], teams[other(player.side)].goals)))
    const list = [...players.values()]
    const eligible = list.filter((player) => player.minutes >= 30)
    const playerOfTheMatch = (eligible.length ? eligible : list).slice().sort((a, b) => b.rating - a.rating)[0] ?? null
    return { teams, players: list, playerOfTheMatch }
}

// Whether the player was on the pitch when this goal went in (approximate: by minutes played and substitution events).
const minutesAt = (id: string, goal: MatchEvent, events: readonly MatchEvent[], snapshot: MatchSnapshot) => {
    const on = events.find((event) => event.type === 'substitution' && event.playerId === id)
    const off = events.find((event) => (event.type === 'substitution' && event.secondaryId === id) || (event.type === 'red_card' && event.playerId === id))
    const started = !on && (snapshot.players.find((player) => player.id === id)?.minutes ?? 0) > 0
    if (!started && !on) return false
    if (on && on.t > goal.t) return false
    return !(off && off.t < goal.t)
}

const WEIGHTS = {
    GK: { goal: 1, assist: 0.6, save: 0.32, conceded: -0.35, clean: 0.7, defensive: 0.1 },
    DEF: { goal: 1.1, assist: 0.6, save: 0, conceded: -0.12, clean: 0.45, defensive: 0.14 },
    MID: { goal: 0.95, assist: 0.55, save: 0, conceded: -0.04, clean: 0.12, defensive: 0.1 },
    FWD: { goal: 0.85, assist: 0.5, save: 0, conceded: 0, clean: 0, defensive: 0.08 }
}

// Role-aware 1–10 rating. Starts at 6.0 and moves with actions the engine actually recorded.
const rate = (player: PlayerStats, result: number, teamConceded: number) => {
    if (player.minutes <= 0) return 0
    const weights = WEIGHTS[positionGroup(player.position)]
    let score = 6
    score += player.goals * weights.goal + player.assists * weights.assist + player.keyPasses * 0.12
    score += player.shotsOnTarget * 0.12 - Math.max(0, player.shots - player.shotsOnTarget) * 0.04
    score += (player.tackles + player.interceptions + player.blocks) * weights.defensive
    score += player.saves * weights.save + player.conceded * weights.conceded
    if (teamConceded === 0 && player.minutes >= 60) score += weights.clean
    score += player.passes ? (player.passesCompleted / player.passes - 0.8) * Math.min(1, player.passes / 30) : 0
    score += player.dribbles * 0.04 - player.possessionLost * 0.035 - player.fouls * 0.05 - player.yellow * 0.3 - (player.red ? 1.3 : 0)
    score += result * 0.25
    const weight = Math.min(1, player.minutes / 45)
    return Math.round(Math.min(10, Math.max(3, 6 + (score - 6) * weight)) * 10) / 10
}
