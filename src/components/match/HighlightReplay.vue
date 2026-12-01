<script setup lang="ts">
import { loadMetadata } from '@/highlights/metadata'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import MatchViewport from '@/components/match/MatchViewport.vue'
import type { CameraMode } from '@/highlights/camera'
import type { TeamInfo } from '@/highlights/types'
import type { HighlightRecord, MatchRecord } from '@/match/history'
import { createStage, FrameStore, type Stage } from '@/match/stage'

const props = defineProps<{ record: MatchRecord; highlights: HighlightRecord; home: TeamInfo; away: TeamInfo }>()
const emit = defineEmits<{ close: [] }>()

const stage = shallowRef<Stage | null>(null)
const index = ref(0)
const time = ref(0)
const camera = ref<CameraMode>('follow')
const store = new FrameStore()
let frame = 0
let last = 0

const windows = computed(() => props.highlights.windows)
const current = computed(() => windows.value[index.value] ?? null)

const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const window = current.value
    if (window) {
        time.value += dt
        if (time.value >= window.end) {
            if (index.value < windows.value.length - 1) {
                index.value += 1
                time.value = windows.value[index.value]!.start
            } else time.value = window.end
        }
    }
    frame = requestAnimationFrame(tick)
}

onMounted(async () => {
    const metadata = await loadMetadata()
    store.push(props.highlights.frames)
    const built = createStage(metadata.characters, props.record.roster, store)
    built.ingest(props.highlights.events)
    stage.value = built
    time.value = windows.value[0]?.start ?? 0
    last = performance.now()
    frame = requestAnimationFrame(tick)
})

onBeforeUnmount(() => cancelAnimationFrame(frame))

const goTo = (next: number) => {
    index.value = Math.max(0, Math.min(windows.value.length - 1, next))
    time.value = windows.value[index.value]?.start ?? 0
}
</script>

<template>
    <section class="replay" aria-label="Highlight replay">
        <header class="replay__head">
            <button type="button" @click="emit('close')">‹ Report</button>
            <p>{{ current?.reason ?? 'Highlights' }} · {{ index + 1 }}/{{ windows.length }}</p>
        </header>
        <MatchViewport v-if="stage" class="replay__pitch" :home="home" :away="away" :roster="record.roster" :frame="() => stage!.frameAt(time)" :camera="camera" />
        <footer class="replay__controls">
            <button type="button" :disabled="index === 0" @click="goTo(index - 1)">Previous</button>
            <button type="button" :disabled="index >= windows.length - 1" @click="goTo(index + 1)">Next</button>
            <button type="button" @click="camera = camera === 'follow' ? 'tactical' : 'follow'">{{ camera === 'follow' ? 'Tactical view' : 'Follow ball' }}</button>
        </footer>
    </section>
</template>

<style scoped>
.replay {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    height: 100%;
    min-height: 0;
}

.replay__head,
.replay__controls {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
}

.replay__head p {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.replay button {
    min-height: 40px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.replay button:disabled {
    color: var(--c-text-faint);
}

.replay__pitch {
    min-height: 240px;
}
</style>
