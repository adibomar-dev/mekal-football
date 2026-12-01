import type { CoreTactics } from './config/tactics.js'
import type { Vec } from './utils/geometry.js'
import type { Random } from './utils/random.js'

// Coordinates: metres, x ∈ [0, length] left → right, y ∈ [0, width] top → bottom. Time: seconds since kick-off.

export type Side = 'home' | 'away'
export type RoleGroup = 'GK' | 'DEF' | 'MID' | 'FWD'

/** Mekal attributes on the 40–99 scale. Goalkeepers store DIV, HAN, KIC, REF, SPD, POS in these slots. */
export interface Attributes {
    pac: number
    sho: number
    pas: number
    dri: number
    def: number
    phy: number
}

/** Physical and technical capabilities derived once from attributes (see systems/attributes.ts). */
export interface Capabilities {
    topSpeed: number
    acceleration: number
    turnRate: number
    carrySpeed: number
    firstTouch: number
    pressResistance: number
    passError: number
    vision: number
    passRange: number
    shotError: number
    shotSpeed: number
    shotConfidence: number
    tackle: number
    intercept: number
    reaction: number
    markingDistance: number
    strength: number
    staminaDrain: number
    jumpReach: number
    /** Goalkeeper-only capabilities (zero for outfield players). */
    diveReach: number
    diveSpeed: number
    handling: number
    reflex: number
    claimReach: number
    positioning: number
}

/** Formation reference in team-relative terms: depth 0 = own goal line, 1 = opponent goal line; lateral 0 = left, 1 = right (facing the attack). */
export interface Slot {
    depth: number
    lateral: number
}

export type IntentKind =
    | 'shape' | 'support' | 'run' | 'mark' | 'press' | 'cover' | 'chase' | 'receive' | 'intercept'
    | 'dribble' | 'hold' | 'keeper' | 'restart' | 'celebrate' | 'scripted'

export interface Intent {
    kind: IntentKind
    target: Vec
    /** 0–1. At or above movement.sprintUrgency the player sprints. */
    urgency: number
    /** Commitment: the intent is kept until this time unless interrupted. */
    until: number
}

/** Scenario-only instructions. Directives choose what a player tries; physics and probability decide what happens. */
export type Directive =
    | { kind: 'moveTo'; waypoints: Vec[]; urgency: number; until?: number }
    | { kind: 'dribbleTo'; waypoints: Vec[]; urgency: number; until?: number }
    | { kind: 'pass'; at: number; toId: string; through?: boolean }
    | { kind: 'shoot'; at: number; aim?: Vec }
    | { kind: 'hold' }

export interface PlayerState {
    id: string
    side: Side
    goalkeeper: boolean
    role: RoleGroup
    slot: Slot
    attributes: Attributes
    caps: Capabilities
    traits: readonly string[]
    onPitch: boolean
    pos: Vec
    vel: Vec
    /** Facing direction. rad */
    facing: number
    intent: Intent
    stamina: number
    /** Earliest time the player may kick or tackle again. */
    readyAt: number
    /** Until this time the player is off balance (after a missed tackle or losing the ball) and cannot play the ball. */
    stunnedUntil: number
    nextDecisionAt: number
    /** Quick Burst state: active until, ready again at, whether last step was a low-speed sprint start, and the marker it is pulling away from. */
    burst: { until: number; readyAt: number; starting: boolean; marker: { id: string; gap: number } | null }
    directive: Directive | null
    /** Seconds on the pitch, for minutes played. */
    seconds: number
}

export type BallStatus = 'controlled' | 'flight' | 'loose' | 'dead'

export interface BallAction {
    kind: 'pass' | 'shot' | 'clearance'
    /** short, long, through_ball, cross, switch_of_play, throw_in, goal_kick, corner, kickoff, header, clearance… */
    route: string
    byId: string
    side: Side
    t: number
    origin: Vec
    target: Vec
    receiverId: string | null
    /** Expected-goals estimate at release (shots only). */
    xg: number | null
}

export interface BallState {
    pos: Vec
    /** Height above the grass. m */
    z: number
    vel: Vec
    vz: number
    status: BallStatus
    ownerId: string | null
    /** A goalkeeper holding the ball in the hands cannot be tackled. */
    held: boolean
    lastTouch: { id: string; side: Side } | null
    action: BallAction | null
}

export type TeamPhase = 'attacking' | 'defending' | 'attacking_transition' | 'defensive_transition' | 'contested' | 'dead_ball'

export interface TeamState {
    side: Side
    /** +1 attacks towards x = length, −1 towards x = 0. */
    attackDir: 1 | -1
    tactics: CoreTactics
    phase: TeamPhase
}

export type Lifecycle = 'kickoff_prep' | 'open_play' | 'dead_ball' | 'goal' | 'restart_prep' | 'half_time' | 'full_time'
export type RestartKind = 'kickoff' | 'throw_in' | 'goal_kick' | 'corner'

export interface Restart {
    kind: RestartKind
    side: Side
    spot: Vec
    takerId: string
}

/** Per player role assigned by the team every positioning.assignInterval. */
export type AssignmentRole = 'carrier' | 'receiver' | 'interceptor' | 'chaser' | 'presser' | 'cover' | 'support' | 'runner' | 'marker' | 'shape' | 'keeper'

export interface Assignment {
    role: AssignmentRole
    /** Marked opponent, for markers. */
    focusId?: string
    /** Where to meet the ball, for receivers, interceptors and chasers. */
    point?: Vec
    /** How far goal-side of the carrier a presser or cover stands. m */
    depth?: number
}

export type CoreEventType =
    | 'kickoff' | 'half_time' | 'full_time'
    | 'pass' | 'pass_completed' | 'interception' | 'possession_change' | 'dribble' | 'tackle'
    | 'shot' | 'goal' | 'save' | 'miss' | 'blocked' | 'keeper_claim'
    | 'corner' | 'throw_in' | 'goal_kick'
    | 'trait'

/**
 * A genuine trait effect (event type 'trait'). `result` is the outcome of the action the trait acted on:
 * success/failure, or 'applied' when there is no separate outcome. `decisive` = the outcome would have been different
 * without the trait (e.g. the tackle roll landed between the base and the boosted chance, or the burst created the separation).
 */
export interface TraitEffect {
    id: string
    related: 'tackle' | 'sprint'
    result: 'success' | 'failure' | 'applied'
    decisive: boolean
}

export interface CoreEvent {
    type: CoreEventType
    t: number
    side: Side | null
    playerId: string | null
    secondaryId: string | null
    outcome: string | null
    route: string | null
    x: number
    y: number
    /** Expected goals for shots and their outcomes. */
    chance: number | null
    /** Traits that decided this event's outcome (credited, not merely applied). */
    traits: string[]
    /** Set on 'trait' events only. */
    trait?: TraitEffect
}

/** Renderer discontinuity: 'ball' = only the ball jumped, 'all' = players and ball were placed. */
export type Discontinuity = 'ball' | 'all'

export interface TraitCounter {
    playerId: string
    trait: string
    opportunities: number
    applied: number
    successes: number
}

export interface MatchState {
    t: number
    period: 1 | 2
    lifecycle: Lifecycle
    lifecycleSince: number
    score: Record<Side, number>
    ball: BallState
    players: PlayerState[]
    teams: Record<Side, TeamState>
    /** side: team in possession (null = contested); lastSide: team of the last player who had control. */
    possession: { side: Side | null; since: number; lastControl: number; lastSide: Side | null }
    /** Seconds of open play each side has been in possession. */
    possessionTime: Record<Side, number>
    restart: Restart | null
    /** How the current carrier got the ball (pass route, rebound…), for shot classification and assists. */
    lastReception: { playerId: string; fromId: string | null; route: string; t: number } | null
    /** Side that kicked off the first half. */
    firstKickoff: Side
    /** Side that scored last; the other side kicks off. */
    lastGoal: Side | null
    assignments: Map<string, Assignment>
    nextAssignAt: number
    supportSpots: Map<string, Vec>
    events: CoreEvent[]
    cut: Discontinuity | null
    traitCounters: Map<string, TraitCounter>
    random: Random
}

export type { CoreTactics, Vec }
