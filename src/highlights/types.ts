// Renderer-independent highlight format. Coordinates are metres on a 104 × 68 pitch, origin top-left,
// home attacks towards x = 104. Times are seconds from the start of the highlight.

export type Side = 'home' | 'away'
export type View = 'down' | 'up' | 'right' | 'left'
export type ActionAnim = 'Pass' | 'Kick' | 'Header' | 'SlideTackle' | 'GKDiveLeft' | 'GKDiveRight' | 'GKCatch' | 'Celebrate' | 'Dejected'
export type LocomotionAnim = 'Idle' | 'Walk' | 'Run' | 'GKReady'
export type AnimName = ActionAnim | LocomotionAnim

export interface Point {
    x: number
    y: number
}

export interface TeamInfo {
    side: Side
    name: string
    short: string
    kit: string
    goalkeeperKit: string
}

export interface HighlightPlayer {
    id: string
    side: Side
    number: number
    name: string
    goalkeeper: boolean
}

export interface Waypoint extends Point {
    t: number
}

export interface PlayerAction {
    playerId: string
    anim: ActionAnim
    t: number
    face?: View
    loop?: boolean
}

export type BallSegment =
    | { kind: 'held'; t0: number; t1: number; playerId: string; hands?: boolean }
    | { kind: 'flight'; t0: number; t1: number; from: Point; to: Point; peak: number }
    | { kind: 'rest'; t0: number; t1: number; at: Point; height: number }

export type HighlightEvent =
    | { kind: 'commentary'; t: number; text: string }
    | { kind: 'goal'; t: number; side: Side; playerId: string; score: { home: number; away: number } }
    | { kind: 'save'; t: number; playerId: string }
    | { kind: 'focus'; t: number; playerId: string; duration: number }

export interface HighlightScript {
    id: string
    title: string
    home: TeamInfo
    away: TeamInfo
    startClock: number
    startScore: { home: number; away: number }
    duration: number
    players: HighlightPlayer[]
    tracks: Record<string, Waypoint[]>
    actions: PlayerAction[]
    ball: BallSegment[]
    events: HighlightEvent[]
}

export interface PlayerFrame {
    id: string
    side: Side
    number: number
    name: string
    goalkeeper: boolean
    x: number
    y: number
    anim: AnimName
    view: View
    frame: number
    featured: boolean
}

export interface BallFrame extends Point {
    height: number
    spin: number
}

export interface MatchFrame {
    t: number
    players: PlayerFrame[]
    ball: BallFrame
    ballOwnerId: string | null
    focusPlayerId: string | null
}
