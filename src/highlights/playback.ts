import { createAnimator } from './animation.js'
import type { CharacterMetadata } from './metadata.js'
import { createSampler, type Sampler } from './sampler.js'
import type { HighlightEvent, HighlightScript, MatchFrame } from './types.js'

export type PlaybackSpeed = 1 | 2 | 4

export interface PlaybackState {
    index: number
    script: HighlightScript
    t: number
    playing: boolean
    speed: PlaybackSpeed
    finished: boolean
    score: { home: number; away: number }
    clock: string
    commentary: { t: number; text: string }[]
}

const AUTO_ADVANCE_PAUSE = 2.5

const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

// Owns highlight time. It never decides outcomes; it only reveals scripted events once their time is reached.
export const createPlayback = (scripts: HighlightScript[], metadata: CharacterMetadata, onChange: (state: PlaybackState) => void) => {
    const animator = createAnimator(metadata)
    let index = 0
    let sampler: Sampler = createSampler(scripts[0]!, animator)
    let t = 0
    let playing = true
    let speed: PlaybackSpeed = 1
    let idle = 0

    const script = () => scripts[index]!
    const reached = (event: HighlightEvent) => event.t <= t

    const state = (): PlaybackState => {
        const current = script()
        const goals = current.events.filter((event): event is Extract<HighlightEvent, { kind: 'goal' }> => event.kind === 'goal' && reached(event))
        return {
            index,
            script: current,
            t,
            playing,
            speed,
            finished: t >= current.duration,
            score: goals.at(-1)?.score ?? current.startScore,
            clock: formatClock(current.startClock + t),
            commentary: current.events.filter((event): event is Extract<HighlightEvent, { kind: 'commentary' }> => event.kind === 'commentary' && reached(event)).map(({ t: at, text }) => ({ t: at, text }))
        }
    }

    const emit = () => onChange(state())

    const load = (next: number) => {
        index = (next + scripts.length) % scripts.length
        sampler = createSampler(script(), animator)
        t = 0
        idle = 0
        playing = true
        emit()
    }

    const tick = (deltaSeconds: number): MatchFrame => {
        const before = { t, count: state().commentary.length, score: state().score }
        if (playing) {
            if (t < script().duration) t = Math.min(script().duration, t + deltaSeconds * speed)
            else {
                idle += deltaSeconds
                if (idle >= AUTO_ADVANCE_PAUSE && index < scripts.length - 1) load(index + 1)
            }
        }
        const after = state()
        if (Math.floor(after.t) !== Math.floor(before.t) || after.commentary.length !== before.count || after.score.home !== before.score.home || after.score.away !== before.score.away || after.finished) emit()
        return sampler.sample(t)
    }

    return {
        tick,
        state,
        play: () => {
            if (t >= script().duration) load(index)
            playing = true
            emit()
        },
        pause: () => {
            playing = false
            emit()
        },
        replay: () => load(index),
        next: () => load(index + 1),
        select: (next: number) => load(next),
        setSpeed: (next: PlaybackSpeed) => {
            speed = next
            emit()
        },
        count: scripts.length
    }
}

export type Playback = ReturnType<typeof createPlayback>
