import type { Animator } from './animation.js'
import { faceTowards, PITCH } from './scriptBuilder.js'
import type { BallFrame, HighlightScript, MatchFrame, PlayerAction, Point, View, Waypoint } from './types.js'

const hermite = (track: Waypoint[], t: number): Point => {
    if (t <= track[0]!.t) return track[0]!
    const last = track.at(-1)!
    if (t >= last.t) return last
    let index = 0
    while (index < track.length - 2 && track[index + 1]!.t <= t) index += 1
    const p0 = track[Math.max(0, index - 1)]!
    const p1 = track[index]!
    const p2 = track[index + 1]!
    const p3 = track[Math.min(track.length - 1, index + 2)]!
    const span = p2.t - p1.t || 1
    const s = (t - p1.t) / span
    const tangent = (a: Waypoint, b: Waypoint, axis: 'x' | 'y') => ((b[axis] - a[axis]) / Math.max(0.001, b.t - a.t)) * span
    const m1 = { x: tangent(p0, p2, 'x') * 0.5, y: tangent(p0, p2, 'y') * 0.5 }
    const m2 = { x: tangent(p1, p3, 'x') * 0.5, y: tangent(p1, p3, 'y') * 0.5 }
    const h00 = 2 * s ** 3 - 3 * s ** 2 + 1
    const h10 = s ** 3 - 2 * s ** 2 + s
    const h01 = -2 * s ** 3 + 3 * s ** 2
    const h11 = s ** 3 - s ** 2
    return { x: h00 * p1.x + h10 * m1.x + h01 * p2.x + h11 * m2.x, y: h00 * p1.y + h10 * m1.y + h01 * p2.y + h11 * m2.y }
}

const lerp = (a: number, b: number, s: number) => a + (b - a) * s
const DT = 0.06

export const createSampler = (script: HighlightScript, animator: Animator) => {
    const actionsBy = new Map<string, PlayerAction[]>()
    script.actions.forEach((action) => actionsBy.set(action.playerId, [...(actionsBy.get(action.playerId) ?? []), action]))
    const lastView = new Map<string, View>()

    const position = (id: string, t: number) => hermite(script.tracks[id] ?? [{ t: 0, x: PITCH.length / 2, y: PITCH.width / 2 }], t)

    const velocity = (id: string, t: number) => {
        const a = position(id, Math.max(0, t - DT))
        const b = position(id, t + DT)
        const span = t - DT < 0 ? t + DT : DT * 2
        return { x: (b.x - a.x) / span, y: (b.y - a.y) / span }
    }

    const currentAction = (id: string, t: number) => {
        const list = actionsBy.get(id)
        if (!list) return null
        let found: PlayerAction | null = null
        for (const action of list) if (action.t <= t) found = action
        return found
    }

    const ownerAt = (t: number) => {
        const segment = script.ball.find((item) => item.kind === 'held' && t >= item.t0 && t < item.t1)
        return segment?.kind === 'held' ? segment : null
    }

    const ballAt = (t: number, views: Map<string, View>): BallFrame => {
        const segment = script.ball.find((item) => t >= item.t0 && t < item.t1) ?? script.ball.at(-1)
        if (!segment) return { x: PITCH.length / 2, y: PITCH.width / 2, height: 0, spin: 0 }
        if (segment.kind === 'flight') {
            const s = Math.min(1, Math.max(0, (t - segment.t0) / (segment.t1 - segment.t0)))
            return { x: lerp(segment.from.x, segment.to.x, s), y: lerp(segment.from.y, segment.to.y, s), height: 4 * segment.peak * s * (1 - s), spin: t * 18 }
        }
        if (segment.kind === 'rest') return { x: segment.at.x, y: segment.at.y, height: segment.height, spin: 0 }
        const holder = position(segment.playerId, t)
        if (segment.hands) return { x: holder.x, y: holder.y - 0.1, height: 1.1, spin: 0 }
        const move = velocity(segment.playerId, t)
        const speed = Math.hypot(move.x, move.y)
        const view = views.get(segment.playerId) ?? 'right'
        const direction = speed > 0.4 ? { x: move.x / speed, y: move.y / speed } : { x: view === 'left' ? -1 : view === 'right' ? 1 : 0, y: view === 'down' ? 1 : view === 'up' ? -1 : 0 }
        const reach = 0.45 + (speed > 0.4 ? 0.35 * Math.abs(Math.sin(t * 5.5)) : 0)
        return { x: holder.x + direction.x * reach, y: holder.y + direction.y * reach + 0.05, height: 0, spin: speed > 0.4 ? t * speed * 3 : 0 }
    }

    const sample = (t: number): MatchFrame => {
        const owner = ownerAt(t)
        const roughBall = ballAt(t, lastView)
        const focus = script.events.filter((event) => event.kind === 'focus' && t >= event.t && t < event.t + event.duration).at(-1)
        const frames = script.players.map((player) => {
            const here = position(player.id, t)
            const move = velocity(player.id, t)
            const speed = Math.hypot(move.x, move.y)
            const view: View = speed > 0.6 ? faceTowards({ x: 0, y: 0 }, move) : faceTowards(here, roughBall)
            lastView.set(player.id, view)
            const action = currentAction(player.id, t)
            const animation = animator.resolve({ t, speed, view, goalkeeper: player.goalkeeper, action })
            const recentAction = action && t - action.t < 2.2 && action.anim !== 'Dejected'
            return {
                ...player,
                x: here.x,
                y: here.y,
                anim: animation.anim,
                view: animation.view,
                frame: animation.frame,
                featured: owner?.playerId === player.id || Boolean(recentAction) || (focus?.kind === 'focus' && focus.playerId === player.id)
            }
        })
        return { t, players: frames, ball: ballAt(t, lastView), ballOwnerId: owner?.playerId ?? null, focusPlayerId: focus?.kind === 'focus' ? focus.playerId : null }
    }

    return { sample }
}

export type Sampler = ReturnType<typeof createSampler>
