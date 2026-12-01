// Renderer-independent frame format. Coordinates are MatchCore metres on a 105 × 68 pitch, origin top-left.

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
    /** Main kit colour (hex), for scoreboard identity. */
    colour?: string
}

export interface HighlightPlayer {
    id: string
    side: Side
    number: number
    name: string
    goalkeeper: boolean
}

export interface PlayerAction {
    playerId: string
    anim: ActionAnim
    t: number
    face?: View
    loop?: boolean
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
