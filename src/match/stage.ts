import { createAnimator } from '../highlights/animation.js'
import { contactDelay, type CharacterMetadata } from '../highlights/metadata.js'
import { PRESENTATION } from '../highlights/presentation.js'
import { faceTowards } from '../highlights/view.js'
import type { ActionAnim, MatchFrame, PlayerAction, PlayerFrame, View } from '../highlights/types.js'
import type { Frame, MatchEvent, RosterEntry } from '../simulation/live/types.js'

const FOCUS_SECONDS = 5

export interface Badge {
    playerId: string
    playstyle: string
    /** 0–1 fade, computed from playback time so replays and skips stay consistent. */
    alpha: number
}

/**
 * Which genuine trait effects get an on-pitch indicator, and how important they are (higher wins when space is short).
 * A failed action shows nothing: the trait acted, but there is nothing worth recognising on the pitch.
 */
export const indicatorPriority = (event: MatchEvent) => {
    const trait = event.trait
    if (event.type !== 'trait' || !trait || trait.result === 'failure') return 0
    return trait.decisive ? 2 : 1
}

export interface StageFrame extends MatchFrame {
    badges: Badge[]
}

const lerp = (a: number, b: number, s: number) => a + (b - a) * s

// Sorted store of engine frames with interpolation. Old frames are pruned unless they belong to a kept window.
export class FrameStore {
    frames: Frame[] = []
    // Cumulative distance each player has run up to each frame (m). Drives stride animation; jumps across cuts are ignored.
    private readonly travelled = new WeakMap<Frame, Float64Array>()

    push(frames: readonly Frame[]) {
        frames.forEach((frame) => {
            const last = this.frames.at(-1)
            if (last && frame.t <= last.t) return
            const slots = frame.positions.length / 2
            const before = last ? this.travelled.get(last) : undefined
            const distances = new Float64Array(slots)
            for (let slot = 0; slot < slots; slot += 1) {
                const previous = before?.[slot] ?? 0
                const ax = last?.positions[slot * 2] ?? -1
                const bx = frame.positions[slot * 2]!
                const step = !last || frame.cut === 'all' || ax < 0 || bx < 0 ? 0 : Math.hypot(bx - ax, frame.positions[slot * 2 + 1]! - last.positions[slot * 2 + 1]!)
                distances[slot] = previous + step
            }
            this.travelled.set(frame, distances)
            this.frames.push(frame)
        })
    }

    /** Distance the player in `slot` has run by time t (interpolated like positions). m */
    distance(slot: number, t: number) {
        const sample = this.sample(t)
        if (!sample) return 0
        const a = this.travelled.get(sample.a)?.[slot] ?? 0
        const b = this.travelled.get(sample.b)?.[slot] ?? a
        return lerp(a, b, sample.mix)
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

    // `mix` interpolates players, `ballMix` the ball. A frame marked as a cut is never interpolated into:
    // the previous frame is held until the cut frame's time, then the view switches.
    sample(t: number) {
        const index = this.index(t)
        if (index < 0) return this.frames[0] ? { a: this.frames[0], b: this.frames[0], mix: 0, ballMix: 0 } : null
        const a = this.frames[index]!
        const b = this.frames[index + 1] ?? a
        const mix = b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 0
        return { a, b, mix: b.cut === 'all' ? 0 : mix, ballMix: b.cut ? 0 : mix }
    }

    /** True when a cut frame lies in (from, to]: velocities measured across it are meaningless. */
    cutBetween(from: number, to: number) {
        for (let index = Math.max(0, this.index(from)); index < this.frames.length && this.frames[index]!.t <= to; index += 1) {
            if (this.frames[index]!.t > from && this.frames[index]!.cut === 'all') return true
        }
        return false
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
    const config = PRESENTATION.traitBadges
    const actions = new Map<string, PlayerAction[]>()
    const seen = new Set<number>()
    const focus: { playerId: string; t: number }[] = []
    const badges: { playerId: string; playstyle: string; t: number; priority: number }[] = []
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
        const mix = sample.ballMix
        return { x: lerp(sample.a.ball[0], sample.b.ball[0], mix), y: lerp(sample.a.ball[1], sample.b.ball[1], mix), h: lerp(sample.a.ball[2], sample.b.ball[2], mix) }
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
            const priority = indicatorPriority(event)
            if (priority && event.playerId && event.trait) {
                // One indicator per player and trait at a time: a repeat within the display time is not shown again.
                const repeat = badges.some((badge) => badge.playerId === event.playerId && badge.playstyle === event.trait!.id && event.t - badge.t < config.seconds)
                if (!repeat) badges.push({ playerId: event.playerId, playstyle: event.trait.id, t: event.t, priority })
            }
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

    // Indicators active at t, never before their event, fading in and out, limited to the most important few.
    const visibleBadges = (t: number): Badge[] =>
        badges
            .filter((badge) => t >= badge.t && t < badge.t + config.seconds)
            .sort((a, b) => b.priority - a.priority || b.t - a.t)
            .slice(0, config.maxVisible)
            .map((badge) => {
                const age = t - badge.t
                return { playerId: badge.playerId, playstyle: badge.playstyle, alpha: Math.min(1, age / config.fadeIn, (config.seconds - age) / config.fadeOut) }
            })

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
        const window = PRESENTATION.locomotion.velocityWindow
        const acrossCut = store.cutBetween(t - window, t + window)
        roster.forEach((entry) => {
            const here = store.position(entry.index, t)
            if (!here) return
            // Rendered world-space velocity: the same interpolated positions the sprite is drawn at.
            const before = acrossCut ? here : store.position(entry.index, t - window) ?? here
            const after = acrossCut ? here : store.position(entry.index, t + window) ?? here
            const move = { x: (after.x - before.x) / (2 * window), y: (after.y - before.y) / (2 * window) }
            const speed = Math.hypot(move.x, move.y)
            const view: View = speed > PRESENTATION.locomotion.idleSpeed ? faceTowards({ x: 0, y: 0 }, move) : faceTowards(here, ball)
            const current = actionAt(entry.id, t)
            const animation = animator.resolve({ t, speed, travelled: store.distance(entry.index, t), view, goalkeeper: entry.goalkeeper, action: current })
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
            badges: visibleBadges(t)
        }
    }

    return { ingest, frameAt }
}

export type Stage = ReturnType<typeof createStage>
