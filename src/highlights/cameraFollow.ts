import type { Point } from './types.js'

export interface CameraFollowConfig {
    /** Seconds for the camera to close ~63% of the gap to its target. Higher = calmer, but further behind the action. */
    timeConstant: number
    /** A target jump larger than this between two rendered frames is a cut (new highlight, restart): snap instead of gliding. m */
    snapDistance: number
}

// Smooth camera centre that glides after its target with exponential, frame-rate-independent easing:
// the same playback looks identical at 30, 60 or 144 fps. It follows interpolated rendered positions (metres),
// so it never steps between simulation snapshots, and it snaps only across genuine discontinuities.
export const createCameraFollow = (config: CameraFollowConfig) => {
    let centre: Point | null = null
    let lastTarget: Point | null = null
    let lastMode: string | null = null

    const update = (target: Point, mode: string, deltaSeconds: number): Point => {
        const jumped = lastTarget !== null && Math.hypot(target.x - lastTarget.x, target.y - lastTarget.y) > config.snapDistance
        // A mode change (follow ↔ tactical ↔ goal focus) glides; a jump within the same mode is a cut and snaps.
        if (!centre || (jumped && mode === lastMode)) centre = { ...target }
        else {
            const blend = 1 - Math.exp(-Math.max(0, deltaSeconds) / config.timeConstant)
            centre = { x: centre.x + (target.x - centre.x) * blend, y: centre.y + (target.y - centre.y) * blend }
        }
        lastTarget = { ...target }
        lastMode = mode
        return centre
    }

    return { update }
}

export type CameraFollow = ReturnType<typeof createCameraFollow>
