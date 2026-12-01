<script setup lang="ts">
import type { CameraMode } from '@/highlights/camera'
import type { HighlightMode } from '@/match/highlights'
import type { VisualSpeed } from '@/match/session'

// Bottom control bar: playback, speed, viewing mode, camera, fullscreen and the tactics workspace.
const MODES: { id: HighlightMode; label: string }[] = [
    { id: 'instant', label: 'Instant Result' },
    { id: 'key', label: 'Key Highlights' },
    { id: 'extended', label: 'Extended Highlights' },
    { id: 'full', label: 'Full Match' }
]
const CAMERAS: { id: CameraMode; label: string }[] = [
    { id: 'follow', label: 'Follow Camera' },
    { id: 'tactical', label: 'Tactical Camera' }
]
const SPEEDS: VisualSpeed[] = [1, 2, 4]

defineProps<{
    paused: boolean
    canPlay: boolean
    canSkip: boolean
    speed: VisualSpeed
    mode: HighlightMode
    modeLocked: boolean
    camera: CameraMode
    showPitchTools: boolean
    canManage: boolean
}>()
const emit = defineEmits<{ toggle: []; skip: []; speed: [speed: VisualSpeed]; mode: [mode: HighlightMode]; camera: [camera: CameraMode]; fullscreen: []; tactics: [] }>()
</script>

<template>
    <nav class="controls" aria-label="Playback">
        <div class="controls__group">
            <button type="button" class="controls__play" :disabled="!canPlay" :aria-label="paused ? 'Play' : 'Pause'" @click="emit('toggle')">
                <svg v-if="paused" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
                <svg v-else viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
            </button>
            <button type="button" class="controls__icon" :disabled="!canSkip" aria-label="Skip to the next moment" title="Skip" @click="emit('skip')">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 6v12l9-6zM15 6h3v12h-3z" fill="currentColor" /></svg>
            </button>
            <div class="controls__speed" role="radiogroup" aria-label="Playback speed">
                <button v-for="item in SPEEDS" :key="item" type="button" role="radio" :aria-checked="speed === item" @click="emit('speed', item)"><span class="num">{{ item }}×</span></button>
            </div>
        </div>

        <div class="controls__group">
            <label class="controls__select">
                <span class="sr-only">Viewing mode</span>
                <select :value="mode" :disabled="modeLocked" @change="emit('mode', ($event.target as HTMLSelectElement).value as HighlightMode)">
                    <option v-for="item in MODES" :key="item.id" :value="item.id">{{ item.label }}</option>
                </select>
            </label>
            <label class="controls__select">
                <span class="sr-only">Camera</span>
                <select :value="camera" @change="emit('camera', ($event.target as HTMLSelectElement).value as CameraMode)">
                    <option v-for="item in CAMERAS" :key="item.id" :value="item.id">{{ item.label }}</option>
                </select>
            </label>
            <button v-if="showPitchTools" type="button" class="controls__icon" aria-label="Fullscreen" title="Fullscreen" @click="emit('fullscreen')">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
            </button>
        </div>

        <button class="controls__tactics" type="button" :disabled="!canManage" @click="emit('tactics')">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /><circle cx="16" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="10" cy="12" r="2" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="18" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="2" /></svg>
            Tactics &amp; Formation
        </button>
    </nav>
</template>

<style scoped>
.controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-2) var(--space-4);
    border-top: 1px solid var(--c-line);
    background: var(--c-surface-sunken);
}

.controls__group {
    display: flex;
    align-items: center;
    gap: var(--space-2);
}

.controls button,
.controls select {
    font: inherit;
    cursor: pointer;
}

.controls button:disabled,
.controls select:disabled {
    cursor: default;
    opacity: 0.4;
}

.controls button:focus-visible,
.controls select:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.controls__play {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border: 0;
    border-radius: 50%;
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.controls__play:not(:disabled):hover {
    filter: brightness(1.08);
}

.controls__icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--c-text);
}

.controls__icon:not(:disabled):hover {
    background: var(--c-surface);
}

.controls__speed {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: var(--c-surface);
}

.controls__speed button {
    min-width: 38px;
    min-height: 30px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: none;
    color: var(--c-text-muted);
    font-size: var(--fs-small);
    font-weight: 700;
}

.controls__speed button[aria-checked='true'] {
    border-color: var(--c-accent);
    color: var(--c-accent);
}

.controls__select select {
    min-height: 36px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: 8px;
    background: var(--c-surface);
    color: var(--c-text);
    font-size: var(--fs-small);
    font-weight: 650;
}

.controls__tactics {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 40px;
    margin-left: auto;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: 8px;
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-size: var(--fs-small);
    font-weight: 800;
}

.controls__tactics:not(:disabled):hover {
    filter: brightness(1.08);
}

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}

@media (max-width: 900px) {
    .controls {
        gap: var(--space-2);
        padding: var(--space-2) var(--space-3);
    }

    .controls__tactics {
        width: 100%;
        justify-content: center;
        margin-left: 0;
    }
}
</style>
