import { UNIT_BY_GROUP, type SquadUnit } from '../config/squadRules.js'
import { findFormation } from '../data/formations.js'
import type { Player } from '../types/player.js'
import { positionGroup } from '../utils/playerRating.js'
import { lineupStrength, unitScore, type LineupEntry } from '../utils/squadAnalysis.js'
import type { Opponent, OpponentPlayer } from '../simulation/opponents/index.js'
import { PRESETS } from '../simulation/tactics.js'

export const PLACEHOLDER_PREFIX = 'placeholder-'

export interface SquadCheck {
    ok: boolean
    errors: string[]
    testSquad: boolean
}

// Rules for starting a match. Incomplete squads stay saved in the builder; they just can't kick off.
export const validateSquad = (entries: readonly LineupEntry[], bench: readonly (Player | null)[], captainId: string | null, allowPlaceholders: boolean): SquadCheck => {
    const errors: string[] = []
    const starters = entries.flatMap((entry) => (entry.player ? [entry.player] : []))
    const ids = new Set(starters.map((player) => player.id))
    const placeholders = [...starters, ...bench.filter((player): player is Player => Boolean(player))].filter((player) => player.id.startsWith(PLACEHOLDER_PREFIX))
    if (starters.length < 11) errors.push(`Pick ${11 - starters.length} more ${11 - starters.length === 1 ? 'player' : 'players'} for the starting XI.`)
    if (ids.size !== starters.length) errors.push('A player appears twice in the starting XI.')
    const keeper = entries.find((entry) => entry.slot.position === 'GK')?.player
    if (!keeper) errors.push('Put a goalkeeper in goal.')
    else if (keeper.position !== 'GK') errors.push(`${keeper.name} is not a registered goalkeeper.`)
    if (!captainId || !ids.has(captainId)) errors.push('Choose a captain from your starting XI.')
    const benchIds = bench.filter((player): player is Player => Boolean(player)).map((player) => player.id)
    if (benchIds.some((id) => ids.has(id)) || new Set(benchIds).size !== benchIds.length) errors.push('A substitute is also listed elsewhere.')
    if (placeholders.length && !allowPlaceholders) errors.push('Placeholder players cannot play matches. Use registered Mekalistas.')
    return { ok: errors.length === 0, errors, testSquad: placeholders.length > 0 }
}

export type UnitStrength = Record<SquadUnit, number | null>

export const opponentStrength = (opponent: Opponent): UnitStrength => {
    const formation = findFormation(opponent.formationId)
    const starters = opponent.players.filter((player) => player.starter)
    const scores: Record<SquadUnit, number[]> = { attack: [], midfield: [], defence: [], goalkeeping: [] }
    formation.slots.forEach((slot, index) => {
        const player = starters[index]
        if (!player) return
        const unit = UNIT_BY_GROUP[positionGroup(slot.position)]
        scores[unit].push(unitScore(player.attributes, unit))
    })
    const average = (values: number[]) => (values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null)
    return { attack: average(scores.attack), midfield: average(scores.midfield), defence: average(scores.defence), goalkeeping: average(scores.goalkeeping) }
}

export const mekalStrength = (entries: LineupEntry[]): UnitStrength => lineupStrength(entries)

const UNIT_LABEL: Record<SquadUnit, string> = { attack: 'attack', midfield: 'midfield', defence: 'defence', goalkeeping: 'goalkeeper' }

// Each statement is derived from the two squads' numbers or the opponent's actual tactical settings.
export const scoutingReport = (opponent: Opponent, mine: UnitStrength) => {
    const theirs = opponentStrength(opponent)
    const units = Object.keys(theirs) as SquadUnit[]
    const strongest = units.filter((unit) => theirs[unit] !== null).sort((a, b) => (theirs[b] ?? 0) - (theirs[a] ?? 0))
    const matchups: { label: string; ours: number | null; theirs: number | null }[] = [
        { label: `Your attack vs their defence`, ours: mine.attack, theirs: theirs.defence },
        { label: `Midfield battle`, ours: mine.midfield, theirs: theirs.midfield },
        { label: `Your defence vs their attack`, ours: mine.defence, theirs: theirs.attack },
        { label: `Goalkeepers`, ours: mine.goalkeeping, theirs: theirs.goalkeeping }
    ]
    const threats = opponent.players
        .filter((player) => player.starter)
        .slice()
        .sort((a, b) => b.overall + b.playstyles.length * 1.5 - (a.overall + a.playstyles.length * 1.5))
        .slice(0, 3)
    const tactics = opponent.tactics
    const tendencies: string[] = []
    if (tactics.pressing === 'high') tendencies.push('Presses high. Expect pressure on your back line, but space can open behind their press.')
    if (tactics.pressing === 'low') tendencies.push('Sits off the ball and rarely presses high.')
    if (tactics.line === 'high') tendencies.push('Holds a high defensive line. Through balls and pace in behind can hurt them.')
    if (tactics.line === 'deep') tendencies.push('Defends deep, so there is little space behind them.')
    if (tactics.tempo === 'fast') tendencies.push('Plays at a fast tempo: quick transitions, but more loose passes.')
    if (tactics.tempo === 'slow') tendencies.push('Slows the game down and keeps the ball.')
    if (tactics.width === 'wide') tendencies.push('Attacks wide and looks for crosses.')
    if (tactics.width === 'narrow') tendencies.push('Stays narrow and crowds the middle.')
    if (tactics.mentality === 'attacking') tendencies.push('Commits players forward, which can leave gaps on the counter.')
    if (tactics.mentality === 'defensive') tendencies.push('Defensive mentality: few players join attacks.')
    const strengths = strongest.slice(0, 1).map((unit) => `Strongest unit: ${UNIT_LABEL[unit]} (${theirs[unit]}).`)
    const weaknesses = strongest.slice(-1).map((unit) => `Weakest unit: ${UNIT_LABEL[unit]} (${theirs[unit]}).`)
    const style = tactics.preset !== 'custom' ? PRESETS[tactics.preset].label : 'Custom setup'
    return { theirs, matchups, threats, tendencies, strengths, weaknesses, style }
}

export const threatLine = (player: OpponentPlayer) => `${player.name} · ${player.position} · ${player.overall}`
