import { PITCH } from './scriptBuilder.js'
import type { MatchFrame, Point } from './types.js'

export type CameraMode = 'tactical' | 'follow'

export interface CameraTarget {
    center: Point
    zoom: 'pitch' | 'follow' | 'focus'
}

const LEAD = 0.35

// Decides what the camera should look at, in pitch metres. The renderer handles smoothing and zoom limits.
export const createCameraController = () => {
    let previousBall: Point | null = null

    const target = (frame: MatchFrame, mode: CameraMode): CameraTarget => {
        const ball = frame.ball
        const drift = previousBall ? { x: (ball.x - previousBall.x) * LEAD * 10, y: (ball.y - previousBall.y) * LEAD * 10 } : { x: 0, y: 0 }
        previousBall = { x: ball.x, y: ball.y }
        if (mode === 'tactical') return { center: { x: PITCH.length / 2, y: PITCH.width / 2 }, zoom: 'pitch' }
        if (frame.focusPlayerId) {
            const player = frame.players.find((candidate) => candidate.id === frame.focusPlayerId)
            if (player) return { center: { x: player.x, y: player.y - 1 }, zoom: 'focus' }
        }
        return { center: { x: ball.x + Math.max(-4, Math.min(4, drift.x)), y: ball.y + Math.max(-3, Math.min(3, drift.y)) }, zoom: 'follow' }
    }

    const reset = () => {
        previousBall = null
    }

    return { target, reset }
}

export type CameraController = ReturnType<typeof createCameraController>
