import { durationOf, rowFor, type CharacterMetadata } from './metadata.js'
import type { AnimName, PlayerAction, View } from './types.js'

const IDLE_SPEED = 0.35
const RUN_SPEED = 3.2

export interface AnimationInput {
    t: number
    speed: number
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

// Chooses the active animation and frame for a player from time alone, so replays and speed changes stay in sync.
export const createAnimator = (metadata: CharacterMetadata) => {
    const actionLength = (action: PlayerAction, view: View) => durationOf(rowFor(metadata, action.anim, view))

    const isActive = (action: PlayerAction, t: number, view: View) => t >= action.t && (action.loop || t < action.t + actionLength(action, view) + 0.12)

    const resolve = ({ t, speed, view, goalkeeper, action }: AnimationInput): AnimationOutput => {
        if (action && isActive(action, t, action.face ?? view)) {
            const face = action.face ?? view
            const row = rowFor(metadata, action.anim, face)
            return { anim: action.anim, view: face, frame: row.row * metadata.columns + frameAt(row.ms, t - action.t, Boolean(action.loop)) }
        }
        const anim: AnimName = speed < IDLE_SPEED ? (goalkeeper ? 'GKReady' : 'Idle') : speed < RUN_SPEED ? 'Walk' : 'Run'
        const row = rowFor(metadata, anim, view)
        const pace = anim === 'Run' ? Math.min(1.5, Math.max(0.8, speed / 6)) : 1
        return { anim, view, frame: row.row * metadata.columns + frameAt(row.ms, t * pace, true) }
    }

    return { resolve, isActive }
}

export type Animator = ReturnType<typeof createAnimator>
