<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { CameraMode } from '@/highlights/camera'
import type { Playback, PlaybackSpeed, PlaybackState } from '@/highlights/playback'
import type { MatchRenderer } from '@/highlights/renderers/types'

const SPEEDS: PlaybackSpeed[] = [1, 2, 4]

const stage = ref<HTMLElement | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const error = ref('')
const state = shallowRef<PlaybackState | null>(null)
const cameraMode = ref<CameraMode>('follow')
let playback: Playback | null = null
let renderer: MatchRenderer | null = null
let lastIndex = -1

const lines = computed(() => (state.value?.commentary ?? []).slice(-3).reverse())
const progress = computed(() => (state.value ? Math.min(1, state.value.t / state.value.script.duration) : 0))

onMounted(async () => {
    try {
        const [{ loadMetadata }, { buildHighlights, HOME, AWAY }, { createPlayback }, { createCameraController }, { createPhaserRenderer }] = await Promise.all([
            import('@/highlights/metadata'),
            import('@/highlights/scenarios'),
            import('@/highlights/playback'),
            import('@/highlights/camera'),
            import('@/highlights/renderers/phaserRenderer')
        ])
        const metadata = await loadMetadata()
        const scripts = buildHighlights(metadata.characters)
        const camera = createCameraController()
        playback = createPlayback(scripts, metadata.characters, (next) => {
            if (next.index !== lastIndex) {
                lastIndex = next.index
                camera.reset()
            }
            state.value = next
        })
        state.value = playback.state()
        playback.pause()
        if (!stage.value) return
        const active = playback
        renderer = createPhaserRenderer(stage.value, metadata, { home: HOME, away: AWAY, players: scripts[0]!.players }, (delta) => {
            const frame = active.tick(delta)
            return { frame, camera: camera.target(frame, cameraMode.value) }
        })
        await renderer.ready
        status.value = 'ready'
        playback.replay()
    } catch (cause) {
        status.value = 'error'
        error.value = cause instanceof Error ? cause.message : 'The match renderer could not start.'
    }
})

onBeforeUnmount(() => {
    renderer?.destroy()
    renderer = null
    playback = null
})

const toggle = () => (state.value?.playing ? playback?.pause() : playback?.play())
</script>

<template>
    <main class="lab">
        <header class="lab__board">
            <RouterLink to="/" class="lab__back" aria-label="Back to Mekal FC">←</RouterLink>
            <div v-if="state" class="lab__score" aria-live="polite">
                <span class="lab__team">{{ state.script.home.short }}</span>
                <span class="lab__goals num">{{ state.score.home }} – {{ state.score.away }}</span>
                <span class="lab__team">{{ state.script.away.short }}</span>
                <span class="lab__clock num">{{ state.clock }}</span>
            </div>
            <p v-if="state" class="lab__title">{{ state.script.title }} <span class="num">{{ state.index + 1 }}/3</span></p>
        </header>

        <div class="lab__stage">
            <div ref="stage" class="lab__canvas" />
            <p v-if="status === 'loading'" class="lab__status" role="status">Loading the match…</p>
            <p v-else-if="status === 'error'" class="lab__status lab__status--error" role="alert">{{ error }}</p>
            <span class="lab__progress" aria-hidden="true"><span :style="{ transform: `scaleX(${progress})` }" /></span>
        </div>

        <section class="lab__commentary" aria-live="polite" aria-label="Commentary">
            <p v-for="(line, index) in lines" :key="`${state?.index}-${line.t}`" :class="{ 'is-latest': index === 0 }">{{ line.text }}</p>
            <p v-if="!lines.length" class="lab__muted">Kick-off…</p>
        </section>

        <nav class="lab__controls" aria-label="Playback">
            <button type="button" :disabled="status !== 'ready'" @click="toggle">{{ state?.playing && !state?.finished ? 'Pause' : 'Play' }}</button>
            <button type="button" :disabled="status !== 'ready'" @click="playback?.replay()">Replay</button>
            <button type="button" :disabled="status !== 'ready'" @click="playback?.next()">Next highlight</button>
            <span class="lab__group" role="radiogroup" aria-label="Playback speed">
                <button v-for="speed in SPEEDS" :key="speed" type="button" role="radio" :aria-checked="state?.speed === speed" :disabled="status !== 'ready'" @click="playback?.setSpeed(speed)">{{ speed }}×</button>
            </span>
            <span class="lab__group" role="radiogroup" aria-label="Camera">
                <button type="button" role="radio" :aria-checked="cameraMode === 'tactical'" @click="cameraMode = 'tactical'">Tactical</button>
                <button type="button" role="radio" :aria-checked="cameraMode === 'follow'" @click="cameraMode = 'follow'">Follow</button>
            </span>
        </nav>
    </main>
</template>

<style scoped>
.lab {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    height: 100svh;
    background: var(--c-canvas);
}

.lab__board {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--c-line);
}

.lab__back {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    color: var(--c-text-muted);
    text-decoration: none;
}

.lab__score {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: var(--space-3);
}

.lab__team {
    font-size: var(--fs-small);
    font-weight: 800;
    letter-spacing: 0.06em;
}

.lab__goals {
    font-size: 1.5rem;
    font-stretch: 62%;
    font-weight: 900;
}

.lab__clock {
    margin-left: var(--space-2);
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--c-accent);
}

.lab__title {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.lab__title .num {
    color: var(--c-text-faint);
}

.lab__stage {
    position: relative;
    min-height: 0;
}

.lab__canvas {
    position: absolute;
    inset: 0;
}

.lab__canvas :deep(canvas) {
    display: block;
    image-rendering: pixelated;
}

.lab__status {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.lab__status--error {
    color: var(--c-danger);
}

.lab__progress {
    position: absolute;
    inset: auto 0 0;
    height: 2px;
    background: var(--c-line);
}

.lab__progress span {
    display: block;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left;
}

.lab__commentary {
    display: grid;
    gap: 2px;
    min-height: 66px;
    padding: var(--space-2) var(--space-4);
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.lab__commentary .is-latest {
    color: var(--c-text);
    font-weight: 600;
}

.lab__muted {
    color: var(--c-text-faint);
}

.lab__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-2) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom));
    border-top: 1px solid var(--c-line);
}

.lab__controls button {
    min-height: 36px;
    padding: 0 var(--space-1);
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.lab__controls button:disabled {
    color: var(--c-text-faint);
    cursor: default;
}

.lab__controls button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.lab__group {
    display: inline-flex;
    gap: var(--space-2);
    padding-left: var(--space-4);
    border-left: 1px solid var(--c-line);
}

.lab__group button {
    color: var(--c-text-muted);
}

.lab__group button[aria-checked='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

@media (max-width: 640px) {
    .lab__board {
        grid-template-columns: auto 1fr;
    }

    .lab__title {
        display: none;
    }

    .lab__controls {
        gap: var(--space-1) var(--space-3);
    }

    .lab__group {
        padding-left: var(--space-3);
    }
}
</style>
