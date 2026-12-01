import type { CharacterMetadata } from '../highlights/metadata.js'
import { createLiveClient, type LiveClient } from '../simulation/live/client.js'
import { computeStats } from '../simulation/live/stats.js'
import type { Chunk, CommandResult, Frame, LiveCommand, LiveSetup, MatchEvent, MatchSnapshot, RosterEntry } from '../simulation/live/types.js'
import { describe, isTimelineEvent } from './commentary.js'
import { addWindow, FULL_MATCH_VISUAL_RATE, ORDINARY_RATE, triggerFor, type HighlightMode, type HighlightWindow } from './highlights.js'
import { createStage, FrameStore, type Stage, type StageFrame } from './stage.js'

export type SessionPhase = 'loading' | 'simulating' | 'highlight' | 'half-time' | 'full-time' | 'error'
export type VisualSpeed = 1 | 2 | 4

export interface CommentaryLine {
    id: number
    /** Match time of the event (s), to keep overlays tied to the action being shown. */
    t: number
    clock: string
    text: string
    type: MatchEvent['type']
    side: MatchEvent['side']
    playstyles: string[]
    playerId: string | null
}

export interface SessionView {
    phase: SessionPhase
    paused: boolean
    mode: HighlightMode
    speed: VisualSpeed
    clock: string
    /** Match time (s): the playback position (keeps running between highlights), or the replay position during a replay. */
    time: number
    period: 1 | 2
    score: { home: number; away: number }
    highlight: HighlightWindow | null
    replaying: boolean
    progress: number
    commentary: CommentaryLine[]
    timeline: MatchEvent[]
    stats: ReturnType<typeof computeStats> | null
    snapshot: MatchSnapshot | null
    management: Pick<MatchSnapshot, 'subs' | 'tactics' | 'formation' | 'takers'> | null
    windows: HighlightWindow[]
    message: string | null
    error: string | null
}

const LOOKAHEAD = 40
const CHUNK = 80
const SAFETY = 13
const EMIT_MS = 200
const KICKOFF_WINDOW = 5
const MATCH_SECONDS = 5400

export interface SessionOptions {
    setup: LiveSetup
    metadata: CharacterMetadata
    mode: HighlightMode
    names: (roster: RosterEntry[]) => { name: (id: string | null) => string; team: (side: MatchEvent['side']) => string }
    onChange: (view: SessionView) => void
}

// Owns one match: the worker, the playback clock and what has been revealed. UI and renderer only read from it.
export class MatchSession {
    roster: RosterEntry[] = []
    readonly store = new FrameStore()
    private client: LiveClient | null = null
    private stage: Stage | null = null
    private readonly options: SessionOptions
    private events: MatchEvent[] = []
    private revealedCount = 0
    private snapshots: MatchSnapshot[] = []
    private windows: HighlightWindow[] = []
    private scanned = 0
    private simTime = 0
    private simDone = false
    private simAtHalf = false
    private requesting = false
    private playback = 0
    private shownTime = 0
    private replay: { window: HighlightWindow; t: number } | null = null
    private phase: SessionPhase = 'loading'
    private paused = false
    private mode: HighlightMode
    private speed: VisualSpeed = 1
    private halfTimeHandled = false
    private message: string | null = null
    private error: string | null = null
    private lastEmit = 0
    private frame = 0
    private lastNow = 0
    private destroyed = false
    private names: ReturnType<SessionOptions['names']> | null = null
    private prunedAt = 0

    constructor(options: SessionOptions) {
        this.options = options
        this.mode = options.mode
    }

    get seed() {
        return this.options.setup.seed
    }

    async start() {
        try {
            this.client = createLiveClient()
            const { roster, chunk } = await this.client.init(this.options.setup)
            this.roster = roster
            this.names = this.options.names(roster)
            this.stage = createStage(this.options.metadata, roster, this.store)
            this.ingest(chunk)
            if (this.mode !== 'instant' && this.mode !== 'full') this.windows.push({ start: 0, end: KICKOFF_WINDOW, eventIds: [], reason: 'Kick-off', key: true })
            this.phase = this.mode === 'instant' ? 'simulating' : 'highlight'
            if (this.mode === 'instant') await this.finishInstantly()
            this.lastNow = performance.now()
            this.loop(this.lastNow)
            this.emit(true)
        } catch (cause) {
            this.fail(cause)
        }
    }

    private fail(cause: unknown) {
        if (this.destroyed) return
        this.phase = 'error'
        this.error = cause instanceof Error ? cause.message : 'The match could not continue.'
        this.emit(true)
    }

    private ingest(chunk: Chunk) {
        this.store.push(chunk.frames)
        this.events.push(...chunk.events)
        this.snapshots.push(chunk.snapshot)
        this.simTime = chunk.snapshot.t
        this.simDone = chunk.snapshot.finished
        this.simAtHalf = chunk.snapshot.atHalfTime
        this.stage?.ingest(chunk.events)
        this.scan()
    }

    // Looks at newly simulated events and opens highlight windows for the current mode.
    private scan() {
        for (; this.scanned < this.events.length; this.scanned += 1) {
            const event = this.events[this.scanned]!
            if (event.t < this.playback) continue
            const trigger = triggerFor(event, this.events.slice(Math.max(0, this.scanned - 80), this.scanned + 1), this.mode)
            if (trigger) addWindow(this.windows, trigger, Math.max(this.playback, this.windows.at(-1)?.end ?? 0))
        }
    }

    private rescan() {
        this.windows = this.windows.filter((window) => window.end <= this.playback || (window.start <= this.playback && window.end > this.playback))
        this.scanned = this.revealedCount
        this.scan()
    }

    private async request() {
        if (this.requesting || !this.client || this.simDone || this.destroyed) return
        if (this.simAtHalf) return
        if (this.simTime - this.playback >= LOOKAHEAD) return
        this.requesting = true
        try {
            this.ingest(await this.client.advance(this.simTime + CHUNK))
        } catch (cause) {
            this.fail(cause)
        } finally {
            this.requesting = false
        }
    }

    private async finishInstantly() {
        while (this.client && !this.simDone && !this.destroyed) {
            if (this.simAtHalf) this.ingest(await this.client.resume())
            else this.ingest(await this.client.advance(this.simTime + 600))
        }
        this.playback = this.simTime
        this.halfTimeHandled = true
        this.reveal()
    }

    private ceiling() {
        return this.simDone || this.simAtHalf ? this.simTime : this.simTime - SAFETY
    }

    private currentWindow() {
        return this.windows.find((window) => this.playback >= window.start && this.playback < window.end) ?? null
    }

    private advance(dt: number) {
        if (this.phase !== 'simulating' && this.phase !== 'highlight') return
        if (this.replay) {
            this.replay.t += dt * this.speed
            if (this.replay.t >= this.replay.window.end) this.replay = null
            return
        }
        if (this.paused) return
        void this.request()
        const ceiling = this.ceiling()
        if (this.mode === 'full') {
            this.playback = Math.max(this.playback, Math.min(ceiling, this.playback + dt * FULL_MATCH_VISUAL_RATE * this.speed))
            this.shownTime = this.playback
            this.phase = 'highlight'
        } else {
            const window = this.currentWindow()
            if (window) {
                this.phase = 'highlight'
                this.playback = Math.max(this.playback, Math.min(ceiling, window.end, this.playback + dt * this.speed))
                this.shownTime = this.playback
                if (this.playback >= window.end) this.phase = 'simulating'
            } else {
                this.phase = 'simulating'
                const next = this.windows.find((candidate) => candidate.start >= this.playback)
                const target = this.playback + dt * ORDINARY_RATE[this.mode]
                this.playback = Math.max(this.playback, Math.min(ceiling, next ? Math.min(target, next.start) : target))
                if (next && this.playback >= next.start) this.phase = 'highlight'
            }
        }
        this.reveal()
    }

    private reveal() {
        let important = false
        while (this.revealedCount < this.events.length && this.events[this.revealedCount]!.t <= this.playback) {
            const event = this.events[this.revealedCount]!
            this.revealedCount += 1
            if (isTimelineEvent(event)) important = true
            if (event.type === 'half_time' && !this.halfTimeHandled && this.mode !== 'instant') {
                this.phase = 'half-time'
                this.halfTimeHandled = true
                break
            }
            if (event.type === 'full_time') {
                this.phase = 'full-time'
                break
            }
        }
        if (important) this.emit(true)
        if (this.playback - this.prunedAt > 30) {
            this.prunedAt = this.playback
            this.store.prune(this.playback - 25, (t) => this.windows.some((window) => t >= window.start - 1 && t <= window.end + 1))
        }
    }

    private loop = (now: number) => {
        if (this.destroyed) return
        const dt = Math.min(0.1, (now - this.lastNow) / 1000)
        this.lastNow = now
        if (!document.hidden) this.advance(dt)
        this.emit(false)
        this.frame = requestAnimationFrame(this.loop)
    }

    // What the renderer should draw right now. During ordinary periods it holds the last shown moment.
    renderFrame(): StageFrame | null {
        if (!this.stage) return null
        const t = this.replay ? this.replay.t : this.shownTime
        return this.stage.frameAt(Math.max(0, t))
    }

    private revealed() {
        return this.events.slice(0, this.revealedCount)
    }

    private snapshotAt(t: number) {
        let found: MatchSnapshot | null = this.snapshots[0] ?? null
        for (const snapshot of this.snapshots) {
            if (snapshot.t > t) break
            found = snapshot
        }
        return found
    }

    private emit(force: boolean) {
        const now = performance.now()
        if (!force && now - this.lastEmit < EMIT_MS) return
        this.lastEmit = now
        this.options.onChange(this.view())
    }

    view(): SessionView {
        const revealed = this.revealed()
        const last = revealed.at(-1)
        const snapshot = this.phase === 'full-time' ? this.snapshots.at(-1) ?? null : this.snapshotAt(this.playback)
        const window = this.currentWindow()
        const detailed = this.mode === 'full' || this.phase === 'highlight'
        const commentary: CommentaryLine[] = []
        if (this.names) {
            for (let index = revealed.length - 1; index >= 0 && commentary.length < 40; index -= 1) {
                const event = revealed[index]!
                const inWindow = this.windows.some((candidate) => event.t >= candidate.start && event.t <= candidate.end)
                const text = describe(event, this.names, detailed && inWindow ? true : this.mode === 'full')
                if (text) commentary.push({ id: event.id, t: event.t, clock: event.clock, text, type: event.type, side: event.side, playstyles: event.playstyles, playerId: event.playerId })
            }
        }
        return {
            phase: this.phase,
            paused: this.paused,
            mode: this.mode,
            speed: this.speed,
            time: this.replay ? this.replay.t : this.playback,
            clock: this.phase === 'full-time' ? 'FT' : this.phase === 'half-time' ? 'HT' : last ? clockAt(this.playback, last.period) : "1'",
            period: last?.period ?? 1,
            score: last?.score ?? { home: 0, away: 0 },
            highlight: this.phase === 'highlight' && this.mode !== 'full' ? window : null,
            replaying: Boolean(this.replay),
            progress: Math.min(1, this.playback / MATCH_SECONDS),
            commentary,
            timeline: revealed.filter(isTimelineEvent),
            stats: snapshot ? computeStats(revealed, snapshot, this.roster) : null,
            snapshot,
            management: this.snapshots.at(-1) ? (({ subs, tactics, formation, takers }) => ({ subs, tactics, formation, takers }))(this.snapshots.at(-1)!) : null,
            windows: this.windows.filter((candidate) => candidate.end <= this.playback && candidate.reason !== 'Kick-off'),
            message: this.message,
            error: this.error
        }
    }

    pause() {
        this.paused = true
        this.emit(true)
    }

    resume() {
        this.paused = false
        this.lastNow = performance.now()
        this.emit(true)
    }

    setSpeed(speed: VisualSpeed) {
        this.speed = speed
        this.emit(true)
    }

    setMode(mode: HighlightMode) {
        if (mode === this.mode || mode === 'instant' && this.phase === 'full-time') return
        this.mode = mode
        if (mode === 'instant') {
            this.phase = 'simulating'
            void this.finishInstantly().then(() => this.emit(true)).catch((cause) => this.fail(cause))
            return
        }
        this.rescan()
        this.emit(true)
    }

    skipHighlight() {
        if (this.replay) {
            this.replay = null
            return this.emit(true)
        }
        const window = this.currentWindow()
        if (!window) return
        this.playback = Math.max(this.playback, Math.min(this.ceiling(), window.end))
        this.shownTime = this.playback
        this.phase = 'simulating'
        this.reveal()
    }

    replayWindow(window: HighlightWindow) {
        if (window.end > this.playback) return
        this.replay = { window, t: window.start }
        this.emit(true)
    }

    async continueSecondHalf() {
        if (this.phase !== 'half-time' || !this.client) return
        try {
            this.ingest(await this.client.resume())
            this.phase = 'simulating'
            this.lastNow = performance.now()
            this.emit(true)
        } catch (cause) {
            this.fail(cause)
        }
    }

    async command(command: LiveCommand): Promise<CommandResult> {
        if (!this.client) return { ok: false, message: 'The match is not running.' }
        try {
            const { result, chunk } = await this.client.command(command)
            this.ingest(chunk)
            this.message = result.ok ? `${result.message}${result.effectiveAt === 'next stoppage' ? '' : ` Takes effect from ${result.effectiveAt}.`}` : result.message
            this.emit(true)
            return result
        } catch (cause) {
            this.fail(cause)
            return { ok: false, message: 'The match engine stopped.' }
        }
    }

    // Data kept for the report and local history: revealed events and the frames of each highlight window.
    archive() {
        return {
            events: this.revealed(),
            snapshot: this.snapshots.at(-1) ?? null,
            roster: this.roster,
            windows: this.windows.filter((window) => window.end <= this.playback),
            frames: this.store.frames.filter((frame) => this.windows.some((window) => frame.t >= window.start && frame.t <= window.end)) as Frame[]
        }
    }

    destroy() {
        this.destroyed = true
        cancelAnimationFrame(this.frame)
        this.client?.terminate()
        this.client = null
    }
}

const clockAt = (t: number, period: 1 | 2) => {
    const half = MATCH_SECONDS / 2
    const end = period === 1 ? half : MATCH_SECONDS
    if (t >= end) return `${end / 60}+${Math.floor((t - end) / 60) + 1}'`
    return `${Math.max(period === 1 ? 1 : half / 60 + 1, Math.floor(t / 60) + 1)}'`
}
