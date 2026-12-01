import { durationOf, rowFor, type CharacterMetadata } from './metadata.js'
import { PRESENTATION } from './presentation.js'
import type { AnimName, PlayerAction, View } from './types.js'

export interface AnimationInput {
    t: number
    /** Rendered world-space speed. m/s */
    speed: number
    /** Cumulative distance this player has run, for stride-locked leg frames. m */
    travelled: number
    view: View
    goalkeeper: boolean
    action: PlayerAction | null
}

export interface AnimationOutput {
    anim: AnimName
    view: View
    frame: number
}

const frameAt = (ms: number[], elapsed: number, loop: boolean) => {
    const total = ms.reduce((sum, value) => sum + value, 0)
    let remaining = elapsed * 1000
    if (loop) remaining %= total
    else if (remaining >= total) return ms.length - 1
    for (let index = 0; index < ms.length; index += 1) {
        remaining -= ms[index]!
        if (remaining < 0) return index
    }
    return ms.length - 1
}

// Chooses the active animation and frame for a player from time and distance alone, so replays and speed changes stay in sync.
// Walk and run frames advance with distance covered (one cycle per stride), so feet never slide or run in place:
// a faster player shows the same stride but covers it in less time.
export const createAnimator = (metadata: CharacterMetadata, config = PRESENTATION.locomotion) => {
    const actionLength = (action: PlayerAction, view: View) => durationOf(rowFor(metadata, action.anim, view))

    const isActive = (action: PlayerAction, t: number, view: View) => t >= action.t && (action.loop || t < action.t + actionLength(action, view) + 0.12)

    const resolve = ({ t, speed, travelled, view, goalkeeper, action }: AnimationInput): AnimationOutput => {
        if (action && isActive(action, t, action.face ?? view)) {
            const face = action.face ?? view
            const row = rowFor(metadata, action.anim, face)
            return { anim: action.anim, view: face, frame: row.row * metadata.columns + frameAt(row.ms, t - action.t, Boolean(action.loop)) }
        }
        if (speed < config.idleSpeed) {
            const row = rowFor(metadata, goalkeeper ? 'GKReady' : 'Idle', view)
            return { anim: goalkeeper ? 'GKReady' : 'Idle', view, frame: row.row * metadata.columns + frameAt(row.ms, t, true) }
        }
        const anim: AnimName = speed < config.runSpeed ? 'Walk' : 'Run'
        const row = rowFor(metadata, anim, view)
        const stride = anim === 'Run' ? config.runStride : config.walkStride
        const phase = ((travelled / stride) % 1 + 1) % 1
        return { anim, view, frame: row.row * metadata.columns + Math.min(row.frames - 1, Math.floor(phase * row.frames)) }
    }

    return { resolve, isActive }
}

export type Animator = ReturnType<typeof createAnimator>
