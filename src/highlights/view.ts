import { PITCH_METRES } from '../simulation/live/types.js'
import type { Point, View } from './types.js'

// Renderer-side pitch size and sprite facing. The pitch matches MatchCore (metres).
export const PITCH = PITCH_METRES

// Picks the sprite direction (four views) that best matches a direction on the pitch.
export const faceTowards = (from: Point, to: Point): View => {
    const dx = to.x - from.x
    const dy = to.y - from.y
    if (Math.abs(dx) >= Math.abs(dy) * 0.8) return dx >= 0 ? 'right' : 'left'
    return dy >= 0 ? 'down' : 'up'
}
