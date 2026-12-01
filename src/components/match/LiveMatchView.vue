<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import CommentaryOverlay from '@/components/match/CommentaryOverlay.vue'
import type { PitchMarker } from '@/components/match/FormationPitch.vue'
import MatchControls from '@/components/match/MatchControls.vue'
import MatchOverview from '@/components/match/MatchOverview.vue'
import MatchScoreboard from '@/components/match/MatchScoreboard.vue'
import MatchTimeline, { type TimelineMarker } from '@/components/match/MatchTimeline.vue'
import MatchViewport from '@/components/match/MatchViewport.vue'
import TacticsWorkspace from '@/components/match/TacticsWorkspace.vue'
import crest from '@/assets/mekal-crest.png'
import { findFormation } from '@/data/formations'
import type { CameraMode } from '@/highlights/camera'
import type { TeamInfo } from '@/highlights/types'
import { formatMatchTime } from '@/match/matchClock'
import type { MatchSession, SessionView } from '@/match/session'
import type { Player } from '@/types/player'

// The match shell: header, one content area, timeline and control bar. The Phaser viewport is created once and stays
// mounted for the whole match; the overview, the tactics workspace and the break cards are layers drawn over it.
const props = defineProps<{ session: MatchSession; view: SessionView; home: TeamInfo; away: TeamInfo; players: Map<string, Player> }>()
const emit = defineEmits<{ report: []; exit: [] }>()

const viewport = ref<InstanceType<typeof MatchViewport> | null>(null)
const camera = ref<CameraMode>('follow')
const workspace = ref(false)
const resumeAfterWorkspace = ref(false)
const goalBanner = ref<{ id: number; side: 'home' | 'away'; scorer: string; detail: string; score: string } | null>(null)
let bannerTimer: ReturnType<typeof setTimeout> | undefined

const roster = computed(() => props.session.roster)
const names = computed(() => new Map(roster.value.map((entry) => [entry.id, entry.name])))
const nameOf = (id: string | null) => (id ? names.value.get(id) ?? 'Unknown' : '')
const surname = (id: string | null) => nameOf(id).split(' - ')[0]!
const homeColour = computed(() => props.home.colour ?? '#5865b8')
const awayColour = computed(() => props.away.colour ?? '#c0392b')

// ── State of play ───────────────────────────────────────────────────────────────────────────────────────────────
const phase = computed(() => props.view.phase)
const atBreak = computed(() => phase.value === 'half-time' || phase.value === 'full-time')
const playing = computed(() => phase.value === 'highlight' || phase.value === 'simulating')
/** The pitch is the content while a highlight (or replay) plays, and always in Full match mode. */
const showPitch = computed(() => !atBreak.value && phase.value !== 'loading' && (props.view.mode === 'full' || phase.value === 'highlight' || props.view.replaying))
const waiting = computed(() => phase.value === 'simulating' && props.view.mode !== 'instant' && !props.view.replaying)

const clock = computed(() => (phase.value === 'full-time' ? 'FT' : phase.value === 'half-time' ? 'HT' : formatMatchTime(props.view.time)))
const status = computed(() => {
    if (workspace.value) return 'Paused'
    if (phase.value === 'loading') return 'Getting ready'
    if (phase.value === 'half-time') return 'Half-time'
    if (phase.value === 'full-time') return 'Full-time'
    if (phase.value === 'error') return 'Stopped'
    if (props.view.replaying) return 'Replay'
    if (props.view.paused) return 'Paused'
    return props.view.period === 1 ? '1st Half' : '2nd Half'
})
const title = computed(() => (workspace.value ? 'Tactics & Formation' : 'Mekal XI'))

const goals = computed(() => props.view.timeline.filter((event) => event.type === 'goal'))
const scorers = computed(() => ({
    home: goals.value.filter((goal) => goal.side === 'home').map((goal) => `${surname(goal.playerId)} ${goal.clock}`),
    away: goals.value.filter((goal) => goal.side === 'away').map((goal) => `${surname(goal.playerId)} ${goal.clock}`)
}))

// ── Overview content ────────────────────────────────────────────────────────────────────────────────────────────
const formationLabel = computed(() => (props.view.management ? findFormation(props.view.management.formation.home).label : null))
const shapeMarkers = computed<PitchMarker[]>(() => {
    const live = props.view.snapshot?.players ?? []
    return roster.value.flatMap((entry) => {
        const state = live.find((player) => player.id === entry.id)
        if (entry.side !== 'home' || !state?.onPitch || state.slotX === null || state.slotY === null) return []
        const parts = entry.name.split(' - ')[0]!.trim().split(/\s+/)
        return [{ id: entry.id, number: entry.number, name: parts.at(-1)!, x: state.slotX, y: state.slotY, goalkeeper: entry.goalkeeper }]
    })
})

// ── Timeline ────────────────────────────────────────────────────────────────────────────────────────────────────
const replayable = (eventId: number) => props.view.windows.some((item) => item.eventIds.includes(eventId))
const timelineMarkers = computed<TimelineMarker[]>(() => props.view.timeline.flatMap((event) => {
    if (event.type !== 'goal' && event.type !== 'substitution' && event.type !== 'red_card') return []
    const label = event.type === 'goal' ? `Goal · ${nameOf(event.playerId)}` : event.type === 'substitution' ? `${nameOf(event.playerId)} on for ${nameOf(event.secondaryId)}` : `Red card · ${nameOf(event.playerId)}`
    return [{ id: event.id, t: event.t, type: event.type, side: event.side, title: `${event.clock} ${label}`, replayable: event.type === 'goal' && replayable(event.id) }]
}))

const replay = (eventId: number) => {
    const window = props.view.windows.find((item) => item.eventIds.includes(eventId))
    if (window && !workspace.value) props.session.replayWindow(window)
}

// ── Controls ────────────────────────────────────────────────────────────────────────────────────────────────────
const togglePlay = () => (props.view.paused ? props.session.resume() : props.session.pause())
const canManage = computed(() => phase.value !== 'full-time' && phase.value !== 'loading' && phase.value !== 'error' && Boolean(props.view.management))

// Opening the workspace pauses the match; closing it resumes only if it was running before. Mode, speed and
// camera are untouched, so play continues exactly as it was.
const openWorkspace = () => {
    if (workspace.value || !canManage.value) return
    resumeAfterWorkspace.value = playing.value && !props.view.paused
    props.session.pause()
    workspace.value = true
}

const closeWorkspace = () => {
    workspace.value = false
    if (resumeAfterWorkspace.value && playing.value) props.session.resume()
    resumeAfterWorkspace.value = false
}

// The match ending (or failing) closes the workspace.
watch(phase, (value) => {
    if (value === 'full-time' || value === 'error') workspace.value = false
})

// ── Goal card when a goal is revealed by playback (never ahead of it) ───────────────────────────────────────────
watch(() => goals.value.length, (count, previous) => {
    if (count <= (previous ?? 0)) return
    const goal = goals.value.at(-1)!
    goalBanner.value = { id: goal.id, side: goal.side === 'away' ? 'away' : 'home', scorer: nameOf(goal.playerId), detail: goal.secondaryId ? `Assist ${nameOf(goal.secondaryId)} · ${goal.clock}` : goal.clock, score: `${goal.score.home}–${goal.score.away}` }
    clearTimeout(bannerTimer)
    bannerTimer = setTimeout(() => (goalBanner.value = null), 3800)
})

onBeforeUnmount(() => clearTimeout(bannerTimer))
</script>

<template>
    <div class="match" :class="{ 'is-pitch': showPitch && !workspace, 'is-workspace': workspace }">
        <MatchScoreboard
            :title="title"
            :home="home"
            :away="away"
            :score="view.score"
            :scorers="scorers"
            :clock="clock"
            :status="status"
            :live="playing && !view.paused && !workspace"
            :compact="showPitch && !workspace"
            @exit="emit('exit')"
        />

        <section class="content" aria-label="Match">
            <MatchViewport ref="viewport" class="content__pitch" :home="home" :away="away" :roster="roster" :frame="() => session.renderFrame()" :camera="camera" :aria-hidden="!showPitch || workspace">
                <template v-if="showPitch">
                    <p v-if="view.replaying" class="tag">Replay</p>
                    <p v-else-if="view.highlight" class="tag">{{ view.highlight.reason }}</p>
                    <CommentaryOverlay :lines="view.commentary" :time="view.time" :important-only="view.mode === 'full'" :home-colour="homeColour" :away-colour="awayColour" />
                    <Transition name="goal">
                        <div v-if="goalBanner" :key="goalBanner.id" class="goal" role="status">
                            <span class="goal__word">Goal</span>
                            <span class="goal__who"><strong>{{ goalBanner.scorer }}</strong><span>{{ goalBanner.detail }}</span></span>
                            <span class="goal__score num">{{ (goalBanner.side === 'home' ? home : away).short }} · {{ goalBanner.score }}</span>
                        </div>
                    </Transition>
                </template>
            </MatchViewport>

            <div v-if="!showPitch && !workspace" class="content__layer is-scroll">
                <MatchOverview :view="view" :home="home" :away="away" :formation-label="formationLabel" :markers="shapeMarkers" :waiting="waiting" />
            </div>

            <div v-if="phase === 'half-time' && !workspace" class="content__layer break">
                <div class="break__card">
                    <p class="break__label">Half-time</p>
                    <p class="break__score num">{{ home.short }} {{ view.score.home }}–{{ view.score.away }} {{ away.short }}</p>
                    <dl v-if="view.stats" class="break__stats">
                        <div><dt>Possession</dt><dd class="num">{{ view.stats.teams.home.possession }}–{{ view.stats.teams.away.possession }}%</dd></div>
                        <div><dt>Shots</dt><dd class="num">{{ view.stats.teams.home.shots }}–{{ view.stats.teams.away.shots }}</dd></div>
                        <div><dt>On target</dt><dd class="num">{{ view.stats.teams.home.shotsOnTarget }}–{{ view.stats.teams.away.shotsOnTarget }}</dd></div>
                    </dl>
                    <div class="break__actions">
                        <button class="btn btn--ghost btn--sm" type="button" @click="openWorkspace">Tactics &amp; Formation</button>
                        <button class="btn btn--primary btn--sm" type="button" @click="session.continueSecondHalf()">Start second half</button>
                    </div>
                </div>
            </div>

            <div v-if="phase === 'full-time'" class="content__layer break">
                <div class="break__card">
                    <p class="break__label">Full-time</p>
                    <div class="final">
                        <span class="final__team"><img :src="crest" alt="" width="44" height="46" />{{ home.name }}</span>
                        <span class="final__score num">{{ view.score.home }}–{{ view.score.away }}</span>
                        <span class="final__team"><span class="final__badge" :style="{ '--team': awayColour }" aria-hidden="true">{{ away.short.slice(0, 3) }}</span>{{ away.name }}</span>
                    </div>
                    <div class="final__scorers">
                        <p>{{ scorers.home.join(', ') }}</p>
                        <p>{{ scorers.away.join(', ') }}</p>
                    </div>
                    <button class="btn btn--primary" type="button" @click="emit('report')">Match report</button>
                </div>
            </div>

            <div v-if="workspace" class="content__layer is-scroll">
                <TacticsWorkspace :session="session" :view="view" :home="home" :roster="roster" @close="closeWorkspace" />
            </div>

            <p v-if="phase === 'error'" class="content__error" role="alert">{{ view.error }}</p>
        </section>

        <template v-if="!workspace">
            <MatchTimeline :time="view.time" :markers="timelineMarkers" :home-colour="homeColour" :away-colour="awayColour" @replay="replay" />
            <MatchControls
                :paused="view.paused"
                :can-play="playing"
                :can-skip="Boolean(view.highlight) || view.replaying"
                :speed="view.speed"
                :mode="view.mode"
                :mode-locked="phase === 'full-time'"
                :camera="camera"
                :show-pitch-tools="showPitch"
                :can-manage="canManage"
                @toggle="togglePlay"
                @skip="session.skipHighlight()"
                @speed="session.setSpeed($event)"
                @mode="session.setMode($event)"
                @camera="camera = $event"
                @fullscreen="viewport?.toggleFullscreen()"
                @tactics="openWorkspace"
            />
        </template>
    </div>
</template>

<style scoped>
.match {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    height: 100%;
    min-height: 0;
    background: var(--c-canvas);
}

.match.is-workspace {
    grid-template-rows: auto minmax(0, 1fr);
}

.content {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
}

.content__pitch {
    position: absolute;
    inset: 0;
}

/* Layers cover the (still running) viewport completely. */
.content__layer {
    position: absolute;
    inset: 0;
    z-index: 2;
    background: var(--c-canvas);
}

.content__layer.is-scroll {
    overflow-y: auto;
    overscroll-behavior: contain;
}

.tag {
    position: absolute;
    top: var(--space-3);
    left: var(--space-3);
    padding: 3px 10px;
    border-radius: 999px;
    background: rgb(9 11 14 / 0.72);
    font-size: 0.75rem;
    font-weight: 700;
}

.content__error {
    position: absolute;
    inset: auto 0 0;
    z-index: 3;
    padding: var(--space-3);
    background: rgb(9 11 14 / 0.9);
    color: var(--c-danger);
    font-size: var(--fs-small);
}

/* Goal card */
.goal {
    position: absolute;
    top: 14%;
    left: 50%;
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4) var(--space-2) var(--space-2);
    border-radius: 8px;
    background: rgb(9 11 14 / 0.9);
    transform: translateX(-50%);
    white-space: nowrap;
}

.goal__word {
    padding: 4px 12px;
    border-radius: 6px;
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-size: 1.25rem;
    font-stretch: 62%;
    font-weight: 900;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}

.goal__who {
    display: grid;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.goal__who strong {
    font-size: 1rem;
    color: var(--c-text);
}

.goal__score {
    font-size: 1.125rem;
    font-weight: 850;
}

.goal-enter-active,
.goal-leave-active {
    transition: opacity 260ms, transform 260ms;
}

.goal-enter-from,
.goal-leave-to {
    opacity: 0;
    transform: translate(-50%, -10px);
}

/* Half-time and full-time */
.break {
    display: grid;
    place-items: center;
    padding: var(--space-4);
    background: rgb(9 11 14 / 0.86);
}

.break__card {
    display: grid;
    justify-items: center;
    gap: var(--space-3);
    width: min(520px, 100%);
    padding: var(--space-5);
    border: 1px solid var(--c-line);
    border-radius: 10px;
    background: var(--c-surface);
    text-align: center;
}

.break__label {
    font-size: var(--fs-small);
    font-weight: 800;
    color: var(--c-accent);
    letter-spacing: 0.04em;
    text-transform: uppercase;
}

.break__score {
    font-size: 1.75rem;
    font-stretch: 62%;
    font-weight: 900;
}

.break__stats {
    display: flex;
    gap: var(--space-5);
}

.break__stats dt {
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.break__stats dd {
    font-weight: 800;
}

.break__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
}

.final {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
}

.final__team {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    font-weight: 800;
}

.final__team img {
    width: 44px;
    height: auto;
}

.final__badge {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2px solid var(--team);
    border-radius: 50%;
    background: color-mix(in srgb, var(--team) 22%, var(--c-surface));
    font-size: 0.75rem;
    font-weight: 900;
}

.final__score {
    font-size: 3rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
}

.final__scorers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-5);
    width: 100%;
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

/* Tablet and phone: the page scrolls; the pitch keeps a fixed aspect and layers grow with their content. */
@media (max-width: 900px) {
    .match {
        height: auto;
        min-height: 100%;
        grid-template-rows: auto auto auto auto;
    }

    .match > :first-child {
        position: sticky;
        top: 0;
        z-index: 4;
    }

    .content {
        aspect-ratio: 16 / 10;
        max-height: 70svh;
        overflow: visible;
    }

    .match:not(.is-pitch) .content {
        aspect-ratio: auto;
        max-height: none;
        min-height: 60svh;
    }

    .match:not(.is-pitch) .content__layer.is-scroll {
        position: relative;
        overflow: visible;
    }

    .goal {
        top: var(--space-3);
        gap: var(--space-2);
    }

    .goal__word {
        font-size: 1rem;
    }

    .final__score {
        font-size: 2.25rem;
    }
}

@media (prefers-reduced-motion: reduce) {
    .goal-enter-active,
    .goal-leave-active {
        transition: none;
    }
}
</style>
