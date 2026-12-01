import type { Position } from '../../types/player.js'
import type { TeamTactics } from '../tactics.js'
import type { Side, SimSideInput } from '../types.js'

// Coordinates are engine metres: x ∈ [0, 105] (left → right), y ∈ [0, 68] (top → bottom). Teams swap ends at half-time.
export const PITCH_METRES = { length: 105, width: 68 }

export type EventType =
    | 'kickoff' | 'half_time' | 'full_time'
    | 'pass' | 'pass_completed' | 'interception' | 'possession_change' | 'dribble' | 'tackle'
    | 'shot' | 'goal' | 'save' | 'miss' | 'blocked'
    | 'foul' | 'advantage' | 'yellow_card' | 'red_card'
    | 'corner' | 'free_kick' | 'penalty' | 'throw_in' | 'goal_kick'
    | 'keeper_claim' | 'aerial_duel' | 'injury'
    | 'substitution' | 'tactical_change' | 'formation_change'

export interface MatchEvent {
    id: number
    t: number
    period: 1 | 2
    clock: string
    type: EventType
    side: Side | null
    playerId: string | null
    secondaryId: string | null
    outcome: string | null
    route: string | null
    x: number
    y: number
    score: { home: number; away: number }
    chance: number | null
    playstyles: string[]
}

export interface RosterEntry {
    index: number
    id: string
    side: Side
    number: number
    name: string
    position: Position
    secondaryPositions: Position[]
    goalkeeper: boolean
    starter: boolean
    playstyles: string[]
    attributes: SimSideInput['starters'][number]['attributes']
}

export interface Frame {
    t: number
    ball: [number, number, number]
    owner: number
    positions: number[]
}

export interface PlayerLive {
    id: string
    onPitch: boolean
    stamina: number
    yellow: number
    red: boolean
    slot: Position | null
    minutes: number
}

export interface SubstitutionState {
    used: number
    windows: number
    pending: { outId: string; inId: string }[]
}

export interface MatchSnapshot {
    t: number
    period: 1 | 2 | 'ended'
    phase: string
    clock: string
    score: { home: number; away: number }
    possession: { home: number; away: number }
    players: PlayerLive[]
    subs: Record<Side, SubstitutionState>
    tactics: Record<Side, TeamTactics>
    formation: Record<Side, string>
    takers: Record<Side, Partial<Record<'penalty' | 'free_kick' | 'corner', string>>>
    playstyles: { playerId: string; playstyle: string; opportunities: number; activations: number }[]
    atHalfTime: boolean
    finished: boolean
}

export interface Chunk {
    events: MatchEvent[]
    frames: Frame[]
    snapshot: MatchSnapshot
}

export interface LiveSetup {
    home: SimSideInput
    away: SimSideInput
    seed: number
    tactics: Record<Side, TeamTactics>
    manual: Side[]
    takers?: Partial<Record<Side, Partial<Record<'penalty' | 'free_kick' | 'corner', string>>>>
    matchLengthSeconds?: number
}

export type LiveCommand =
    | { kind: 'tactics'; side: Side; tactics: TeamTactics }
    | { kind: 'substitute'; side: Side; outId: string; inId: string }
    | { kind: 'cancelSubstitute'; side: Side; outId: string }
    | { kind: 'formation'; side: Side; formation: string; slots: Record<string, { position: Position; x: number }> }
    | { kind: 'takers'; side: Side; takers: Partial<Record<'penalty' | 'free_kick' | 'corner', string>> }

export type CommandResult = { ok: true; message: string; effectiveAt: string } | { ok: false; message: string }
