import { PITCH } from './view.js'
import type { MatchFrame, Point } from './types.js'

export type CameraMode = 'tactical' | 'follow'

export interface CameraTarget {
    center: Point
    zoom: 'pitch' | 'follow' | 'focus'
}

// Decides what the camera should look at, in pitch metres. The renderer handles smoothing, the follow deadzone and zoom.
// Tactical shows the whole pitch (team shape); follow tracks the ball; a goal focuses on the scorer.
export const createCameraController = () => {
    const target = (frame: MatchFrame, mode: CameraMode): CameraTarget => {
        if (mode === 'tactical') return { center: { x: PITCH.length / 2, y: PITCH.width / 2 }, zoom: 'pitch' }
        if (frame.focusPlayerId) {
            const player = frame.players.find((candidate) => candidate.id === frame.focusPlayerId)
            if (player) return { center: { x: player.x, y: player.y - 1 }, zoom: 'focus' }
        }
        return { center: { x: frame.ball.x, y: frame.ball.y }, zoom: 'follow' }
    }

    return { target }
}

export type CameraController = ReturnType<typeof createCameraController>
