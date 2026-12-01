import { createAnimator } from '../highlights/animation.js'
import { contactDelay, type CharacterMetadata } from '../highlights/metadata.js'
import { faceTowards } from '../highlights/scriptBuilder.js'
import type { ActionAnim, MatchFrame, PlayerAction, PlayerFrame, View } from '../highlights/types.js'
import type { Frame, MatchEvent, RosterEntry } from '../simulation/live/types.js'

const BADGE_SECONDS = 1.8
const FOCUS_SECONDS = 5
const BADGE_EVENTS = new Set(['goal', 'save', 'penalty', 'blocked', 'tackle', 'interception', 'keeper_claim', 'free_kick', 'corner', 'aerial_duel'])

export interface Badge {
    playerId: string
    playstyle: string
}

export interface StageFrame extends MatchFrame {
    badges: Badge[]
}

const lerp = (a: number, b: number, s: number) => a + (b - a) * s

// Sorted store of engine frames with interpolation. Old frames are pruned unless they belong to a kept window.
export class FrameStore {
    frames: Frame[] = []

    push(frames: readonly Frame[]) {
        frames.forEach((frame) => {
            if (!this.frames.length || frame.t > this.frames.at(-1)!.t) this.frames.push(frame)
        })
    }

    index(t: number) {
        let low = 0
        let high = this.frames.length - 1
        let found = -1
        while (low <= high) {
            const mid = (low + high) >> 1
            if (this.frames[mid]!.t <= t) {
                found = mid
                low = mid + 1
            } else high = mid - 1
        }
        return found
    }

    sample(t: number) {
        const index = this.index(t)
        if (index < 0) return this.frames[0] ? { a: this.frames[0], b: this.frames[0], mix: 0 } : null
        const a = this.frames[index]!
        const b = this.frames[index + 1] ?? a
        return { a, b, mix: b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 0 }
    }

    position(slot: number, t: number) {
        const sample = this.sample(t)
        if (!sample) return null
        const ax = sample.a.positions[slot * 2]!
        const bx = sample.b.positions[slot * 2]!
        if (ax < 0 && bx < 0) return null
        if (ax < 0 || bx < 0) {
            const frame = ax < 0 ? sample.b : sample.a
            return { x: frame.positions[slot * 2]!, y: frame.positions[slot * 2 + 1]! }
        }
        return { x: lerp(ax, bx, sample.mix), y: lerp(sample.a.positions[slot * 2 + 1]!, sample.b.positions[slot * 2 + 1]!, sample.mix) }
    }

    prune(before: number, keep: (t: number) => boolean) {
        this.frames = this.frames.filter((frame) => frame.t >= before || keep(frame.t))
    }
}

// Builds renderer frames from authoritative engine frames and events. It never invents outcomes.
export const createStage = (metadata: CharacterMetadata, roster: readonly RosterEntry[], store: FrameStore) => {
    const animator = createAnimator(metadata)
    const actions = new Map<string, PlayerAction[]>()
    const seen = new Set<number>()
    const focus: { playerId: string; t: number }[] = []
    const badges: { playerId: string; playstyle: string; t: number }[] = []
    const byId = new Map(roster.map((entry) => [entry.id, entry]))

    const add = (action: PlayerAction) => {
        const list = actions.get(action.playerId) ?? []
        list.push(action)
        list.sort((a, b) => a.t - b.t)
        actions.set(action.playerId, list)
    }

    const ballAt = (t: number) => {
        const sample = store.sample(t)
        if (!sample) return null
        return { x: lerp(sample.a.ball[0], sample.b.ball[0], sample.mix), y: lerp(sample.a.ball[1], sample.b.ball[1], sample.mix), h: lerp(sample.a.ball[2], sample.b.ball[2], sample.mix) }
    }

    const faceFor = (playerId: string, t: number, fallback: View): View => {
        const entry = byId.get(playerId)
        const here = entry ? store.position(entry.index, t) : null
        const after = ballAt(t + 0.4)
        if (!here || !after || Math.hypot(after.x - here.x, after.y - here.y) < 0.3) return fallback
        return faceTowards(here, after)
    }

    const action = (playerId: string | null, anim: ActionAnim, eventTime: number, loop = false) => {
        if (!playerId || !byId.has(playerId)) return
        const face = faceFor(playerId, eventTime, 'right')
        const start = loop ? eventTime : eventTime - contactDelay(metadata, anim, face)
        add({ playerId, anim, t: start, face, loop })
    }

    // Translates events into animation cues. Called as events arrive; safe to call twice for the same event.
    const ingest = (events: readonly MatchEvent[]) => {
        events.forEach((event) => {
            if (seen.has(event.id)) return
            seen.add(event.id)
            switch (event.type) {
                case 'pass':
                    action(event.playerId, event.route === 'cross' || event.route === 'switch_of_play' ? 'Kick' : 'Pass', event.t)
                    break
                case 'shot':
                case 'penalty':
                    action(event.playerId, 'Kick', event.t)
                    break
                case 'free_kick':
                case 'corner':
                case 'goal_kick':
                    action(event.playerId, 'Kick', event.t)
                    break
                case 'tackle':
                    action(event.playerId, 'SlideTackle', event.t)
                    break
                case 'aerial_duel':
                    action(event.playerId, 'Header', event.t)
                    if (event.secondaryId) action(event.secondaryId, 'Header', event.t)
                    break
                case 'save': {
                    const keeper = event.playerId ? byId.get(event.playerId) : undefined
                    const at = keeper ? store.position(keeper.index, event.t) : null
                    const offset = at ? event.y - at.y : 0
                    const dive: ActionAnim = Math.abs(offset) < 1 ? 'GKCatch' : offset > 0 === (keeper?.side === 'home') ? 'GKDiveRight' : 'GKDiveLeft'
                    if (event.playerId) add({ playerId: event.playerId, anim: dive, t: event.t - (dive === 'GKCatch' ? 0.2 : 0.35), face: faceFor(event.playerId, event.t - 0.3, 'right') })
                    break
                }
                case 'keeper_claim':
                    if (event.playerId) add({ playerId: event.playerId, anim: 'GKCatch', t: event.t - 0.2 })
                    break
                case 'goal':
                    if (event.playerId) {
                        add({ playerId: event.playerId, anim: 'Celebrate', t: event.t + 0.5, loop: true })
                        add({ playerId: event.playerId, anim: 'Celebrate', t: event.t + 0.5 + FOCUS_SECONDS + 3, loop: false })
                        focus.push({ playerId: event.playerId, t: event.t + 0.4 })
                    }
                    roster.filter((entry) => entry.side !== event.side).forEach((entry) => {
                        add({ playerId: entry.id, anim: 'Dejected', t: event.t + 1, loop: true })
                        add({ playerId: entry.id, anim: 'Dejected', t: event.t + FOCUS_SECONDS + 2, loop: false })
                    })
                    break
            }
            if (event.playstyles.length && event.playerId && BADGE_EVENTS.has(event.type)) event.playstyles.forEach((playstyle) => badges.push({ playerId: event.playerId!, playstyle, t: event.t }))
        })
    }

    const actionAt = (playerId: string, t: number) => {
        const list = actions.get(playerId)
        if (!list) return null
        let found: PlayerAction | null = null
        for (const item of list) {
            if (item.t > t) break
            found = item
        }
        return found
    }

    const ballSpin = (t: number, ball: { x: number; y: number }) => {
        const next = ballAt(t + 0.1)
        const speed = next ? Math.hypot(next.x - ball.x, next.y - ball.y) * 10 : 0
        return speed > 0.5 ? t * Math.min(24, 4 + speed) : 0
    }

    const frameAt = (t: number): StageFrame | null => {
        const sample = store.sample(t)
        if (!sample) return null
        const ownerIndex = sample.mix < 0.5 ? sample.a.owner : sample.b.owner
        const ball = ballAt(t)!
        const players: PlayerFrame[] = []
        roster.forEach((entry) => {
            const here = store.position(entry.index, t)
            if (!here) return
            const before = store.position(entry.index, t - 0.15) ?? here
            const after = store.position(entry.index, t + 0.15) ?? here
            const move = { x: (after.x - before.x) / 0.3, y: (after.y - before.y) / 0.3 }
            const speed = Math.hypot(move.x, move.y)
            const view: View = speed > 0.6 ? faceTowards({ x: 0, y: 0 }, move) : faceTowards(here, ball)
            const current = actionAt(entry.id, t)
            const animation = animator.resolve({ t, speed, view, goalkeeper: entry.goalkeeper, action: current })
            players.push({
                id: entry.id,
                side: entry.side,
                number: entry.number,
                name: entry.name,
                goalkeeper: entry.goalkeeper,
                x: here.x,
                y: here.y,
                anim: animation.anim,
                view: animation.view,
                frame: animation.frame,
                featured: entry.index === ownerIndex || Boolean(current && t - current.t < 1.6 && current.anim !== 'Dejected')
            })
        })
        const focusing = focus.filter((item) => t >= item.t && t < item.t + FOCUS_SECONDS).at(-1)
        return {
            t,
            players,
            ball: { x: ball.x, y: ball.y, height: ball.h, spin: ballSpin(t, ball) },
            ballOwnerId: ownerIndex >= 0 ? roster[ownerIndex]?.id ?? null : null,
            focusPlayerId: focusing?.playerId ?? null,
            badges: badges.filter((badge) => t >= badge.t && t < badge.t + BADGE_SECONDS)
        }
    }

    return { ingest, frameAt }
}

export type Stage = ReturnType<typeof createStage>
