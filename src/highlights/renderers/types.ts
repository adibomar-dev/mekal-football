import type { CameraTarget } from '../camera.js'
import type { HighlightPlayer, MatchFrame, TeamInfo } from '../types.js'

export interface RendererScene {
    home: TeamInfo
    away: TeamInfo
    players: HighlightPlayer[]
    pitch?: { length: number; width: number }
    badgeIcons?: Record<string, string>
}

export interface RenderBadge {
    playerId: string
    playstyle: string
    /** 0–1 opacity for the entrance and exit fade. */
    alpha: number
}

// Called once per rendered frame with the elapsed real time. Returns what to draw; the renderer never changes it.
export type FrameSource = (deltaSeconds: number) => { frame: (MatchFrame & { badges?: RenderBadge[] }) | null; camera: CameraTarget }

export interface MatchRenderer {
    ready: Promise<void>
    destroy: () => void
}
