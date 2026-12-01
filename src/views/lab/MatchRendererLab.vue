<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { CameraMode } from '@/highlights/camera'
import type { AssetMetadata } from '@/highlights/metadata'
import type { MatchRenderer } from '@/highlights/renderers/types'
import { describe } from '@/match/commentary'
import { teamInfo } from '@/match/kits'
import type { prepareScenario as Prepare } from '@/match/scenarioPlayback'
import type { Stage } from '@/match/stage'
import { SCENARIOS } from '@/matchcore/scenarios'

// Dev-only MatchCore lab: pick a validation scenario (source: src/matchcore/scenarios.ts). The scenario is simulated
// in full first, then played back through the production stage and Phaser renderer.

type Prepared = ReturnType<typeof Prepare>

const SPEEDS = [0.5, 1, 2, 4] as const
const HOME = teamInfo('home', 'Home', 'HOM', 'Mekal/Mekal_Home.png', 'Mekal/Mekal_GK_Green.png')
const AWAY = teamInfo('away', 'Away', 'AWY', 'Plain/Plain_SkyBlue.png', 'Goalkeeper/GK_Orange.png')

const canvas = ref<HTMLElement | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const error = ref('')
const index = ref(0)
const t = ref(0)
const playing = ref(true)
const speed = ref<(typeof SPEEDS)[number]>(1)
const cameraMode = ref<CameraMode>('tactical')
const prepared = shallowRef<Prepared | null>(null)
let stage: Stage | null = null
let renderer: MatchRenderer | null = null
let metadata: AssetMetadata | null = null
let modules: { prepareScenario: typeof Prepare; createStage: typeof import('@/match/stage').createStage; createCameraController: typeof import('@/highlights/camera').createCameraController; createPhaserRenderer: typeof import('@/highlights/renderers/phaserRenderer').createPhaserRenderer } | null = null

const scenario = computed(() => SCENARIOS[index.value]!)
const names = computed(() => new Map((prepared.value?.roster ?? []).map((entry) => [entry.id, entry.name])))
const context = { name: (id: string | null) => names.value.get(id ?? '') ?? '', team: (side: 'home' | 'away' | null) => (side === 'away' ? 'Away' : 'Home') }
const revealed = computed(() => (prepared.value?.events ?? []).filter((event) => event.t <= t.value))
const lines = computed(() => revealed.value.flatMap((event) => {
    const text = describe(event, context, true) ?? (['throw_in', 'goal_kick', 'pass_completed', 'dribble', 'possession_change'].includes(event.type) ? `${event.type.replace('_', ' ')}: ${context.name(event.playerId)}` : null)
    return text ? [{ id: event.id, text: `${event.t.toFixed(1)}s · ${text}` }] : []
}).slice(-4).reverse())
const score = computed(() => revealed.value.at(-1)?.score ?? { home: 0, away: 0 })
const progress = computed(() => Math.min(1, t.value / scenario.value.duration))

// Live speed readout per player, measured from the engine frames (m/s).
const readout = computed(() => {
    const store = prepared.value?.store
    if (!store) return []
    return (prepared.value?.roster ?? []).flatMap((entry) => {
        const a = store.position(entry.index, Math.max(0, t.value - 0.1))
        const b = store.position(entry.index, t.value)
        return a && b ? [{ id: entry.id, name: entry.name, speed: Math.hypot(b.x - a.x, b.y - a.y) / 0.1, x: b.x }] : []
    })
})

const mount = async () => {
    if (!modules || !metadata || !canvas.value) return
    renderer?.destroy()
    const run = modules.prepareScenario(scenario.value)
    prepared.value = run
    stage = modules.createStage(metadata.characters, run.roster, run.store)
    stage.ingest(run.events)
    t.value = 0
    playing.value = true
    const camera = modules.createCameraController()
    renderer = modules.createPhaserRenderer(canvas.value, metadata, { home: HOME, away: AWAY, players: run.roster.map(({ id, side, number, name, goalkeeper }) => ({ id, side, number, name, goalkeeper })), pitch: { length: 105, width: 68 } }, (delta) => {
        if (playing.value) t.value = Math.min(run.duration, t.value + delta * speed.value)
        const frame = stage?.frameAt(t.value) ?? null
        return { frame, camera: frame ? camera.target(frame, cameraMode.value) : { center: { x: 52.5, y: 34 }, zoom: 'pitch' } }
    })
    await renderer.ready
}

onMounted(async () => {
    try {
        const [{ loadMetadata }, { prepareScenario }, { createStage }, { createCameraController }, { createPhaserRenderer }] = await Promise.all([
            import('@/highlights/metadata'),
            import('@/match/scenarioPlayback'),
            import('@/match/stage'),
            import('@/highlights/camera'),
            import('@/highlights/renderers/phaserRenderer')
        ])
        modules = { prepareScenario, createStage, createCameraController, createPhaserRenderer }
        metadata = await loadMetadata()
        await mount()
        status.value = 'ready'
    } catch (cause) {
        status.value = 'error'
        error.value = cause instanceof Error ? cause.message : 'The lab could not start.'
    }
})

watch(index, () => void mount())

onBeforeUnmount(() => {
    renderer?.destroy()
    renderer = null
})

const replay = () => {
    t.value = 0
    playing.value = true
}
</script>

<template>
    <main class="lab">
        <header class="lab__board">
            <RouterLink to="/" class="lab__back" aria-label="Back to Mekal FC">←</RouterLink>
            <div class="lab__score" aria-live="polite">
                <span class="lab__team">HOME</span>
                <span class="lab__goals num">{{ score.home }} – {{ score.away }}</span>
                <span class="lab__team">AWAY</span>
                <span class="lab__clock num">{{ t.toFixed(1) }}s</span>
            </div>
            <label class="lab__title">
                <span class="sr-only">Scenario</span>
                <select v-model.number="index" class="lab__select">
                    <option v-for="(item, position) in SCENARIOS" :key="item.id" :value="position">{{ item.title }}</option>
                </select>
            </label>
        </header>

        <div class="lab__stage">
            <div ref="canvas" class="lab__canvas" />
            <p v-if="status === 'loading'" class="lab__status" role="status">Simulating…</p>
            <p v-else-if="status === 'error'" class="lab__status lab__status--error" role="alert">{{ error }}</p>
            <span class="lab__progress" aria-hidden="true"><span :style="{ transform: `scaleX(${progress})` }" /></span>
        </div>

        <section class="lab__commentary" aria-live="polite" aria-label="Scenario">
            <p class="lab__muted">{{ scenario.description }}</p>
            <p class="lab__readout num">
                <span v-for="row in readout" :key="row.id">{{ row.name }} {{ row.speed.toFixed(1) }} m/s · x {{ row.x.toFixed(1) }}</span>
            </p>
            <p v-for="(line, position) in lines" :key="line.id" :class="{ 'is-latest': position === 0 }">{{ line.text }}</p>
        </section>

        <nav class="lab__controls" aria-label="Playback">
            <button type="button" :disabled="status !== 'ready'" @click="playing = !playing">{{ playing ? 'Pause' : 'Play' }}</button>
            <button type="button" :disabled="status !== 'ready'" @click="replay">Replay</button>
            <button type="button" :disabled="status !== 'ready'" @click="index = (index + 1) % SCENARIOS.length">Next scenario</button>
            <span class="lab__group" role="radiogroup" aria-label="Playback speed">
                <button v-for="option in SPEEDS" :key="option" type="button" role="radio" :aria-checked="speed === option" :disabled="status !== 'ready'" @click="speed = option">{{ option }}×</button>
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

.lab__select {
    min-height: 36px;
    max-width: 100%;
    border: 1px solid var(--c-line);
    background: var(--c-canvas);
    color: var(--c-text);
    font: inherit;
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
    color: var(--c-text-muted);
}

.lab__readout {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    color: var(--c-text);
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
        grid-column: 1 / -1;
    }

    .lab__controls {
        gap: var(--space-1) var(--space-3);
    }

    .lab__group {
        padding-left: var(--space-3);
    }
}
</style>
