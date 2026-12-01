import type { Discontinuity, MatchState } from '../../matchcore/types.js'
import type { Frame } from './types.js'

// Centimetre precision: decimetre rounding added up to ±0.5 m/s of visible speed noise at 0.2 s frames.
const round = (value: number) => Math.round(value * 100) / 100

// Snapshot of MatchCore state for playback. Player slots follow the order of state.players (= roster order).
export const frameFromState = (state: MatchState, cut: Discontinuity | null): Frame => {
    const positions = new Array<number>(state.players.length * 2).fill(-1)
    let owner = -1
    state.players.forEach((player, index) => {
        if (player.id === state.ball.ownerId) owner = index
        if (!player.onPitch) return
        positions[index * 2] = round(player.pos.x)
        positions[index * 2 + 1] = round(player.pos.y)
    })
    const frame: Frame = { t: Math.round(state.t * 100) / 100, ball: [round(state.ball.pos.x), round(state.ball.pos.y), round(state.ball.z)], owner, positions }
    if (cut) frame.cut = cut
    return frame
}
