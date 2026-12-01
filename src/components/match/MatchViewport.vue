<script setup lang="ts">
import { loadMetadata } from '@/highlights/metadata'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { CameraMode } from '@/highlights/camera'
import type { TeamInfo } from '@/highlights/types'
import type { MatchRenderer } from '@/highlights/renderers/types'
import type { StageFrame } from '@/match/stage'
import type { RosterEntry } from '@/simulation/live/types'
import { getPlaystyleIcon } from '@/utils/playerMetadata'

const props = defineProps<{ home: TeamInfo; away: TeamInfo; roster: RosterEntry[]; frame: () => StageFrame | null; camera: CameraMode; dimmed?: boolean }>()
const emit = defineEmits<{ ready: []; error: [message: string] }>()

const host = ref<HTMLElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
let renderer: MatchRenderer | null = null
let destroyed = false

const toggleFullscreen = async () => {
    if (!host.value) return
    if (document.fullscreenElement) await document.exitFullscreen()
    else await host.value.requestFullscreen?.().catch(() => undefined)
}

onMounted(async () => {
    try {
        const [{ createCameraController }, { createPhaserRenderer }] = await Promise.all([
            import('@/highlights/camera'),
            import('@/highlights/renderers/phaserRenderer')
        ])
        const metadata = await loadMetadata()
        if (destroyed || !stage.value) return
        const camera = createCameraController()
        const badgeIcons = Object.fromEntries([...new Set(props.roster.flatMap((entry) => entry.playstyles))].flatMap((id) => {
            const url = getPlaystyleIcon(id)
            return url ? [[id, url]] : []
        }))
        renderer = createPhaserRenderer(stage.value, metadata, { home: props.home, away: props.away, players: props.roster.map(({ id, side, number, name, goalkeeper }) => ({ id, side, number, name, goalkeeper })), pitch: { length: 105, width: 68 }, badgeIcons }, () => {
            const frame = props.frame()
            return { frame, camera: frame ? camera.target(frame, props.camera) : { center: { x: 52.5, y: 34 }, zoom: 'pitch' as const } }
        })
        await renderer.ready
        if (destroyed) return
        status.value = 'ready'
        emit('ready')
    } catch (error) {
        status.value = 'error'
        emit('error', error instanceof Error ? error.message : 'The match view could not load.')
    }
})

onBeforeUnmount(() => {
    destroyed = true
    renderer?.destroy()
    renderer = null
})

defineExpose({ toggleFullscreen })
</script>

<template>
    <div ref="host" class="viewport" :class="{ 'is-dimmed': dimmed }">
        <div ref="stage" class="viewport__stage" />
        <p v-if="status === 'loading'" class="viewport__status" role="status">Loading the stadium…</p>
        <p v-else-if="status === 'error'" class="viewport__status is-error" role="alert">The match view couldn't load. The match still runs: follow it in the commentary.</p>
        <slot />
    </div>
</template>

<style scoped>
.viewport {
    position: relative;
    min-height: 0;
    overflow: hidden;
    background: #0b0e12;
}

.viewport__stage {
    position: absolute;
    inset: 0;
    transition: filter 300ms;
}

.viewport.is-dimmed .viewport__stage {
    filter: brightness(0.42) saturate(0.6);
}

.viewport__stage :deep(canvas) {
    display: block;
    image-rendering: pixelated;
}

.viewport__status {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: var(--space-4);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
    text-align: center;
}

.viewport__status.is-error {
    color: var(--c-danger);
}

.viewport:fullscreen {
    background: #000;
}

@media (prefers-reduced-motion: reduce) {
    .viewport__stage {
        transition: none;
    }
}
</style>
