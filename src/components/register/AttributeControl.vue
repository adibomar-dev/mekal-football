<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ code: string; name: string; value: number; min: number; max: number; limit: number; nextCost: number | null; affordable: boolean }>()
const emit = defineEmits<{ change: [value: number] }>()

const COMMIT_INTERVAL_MS = 120

const live = ref(props.value)
const dragging = ref(false)
let pending: number | null = null
let scheduled = false
let timer: ReturnType<typeof setTimeout> | undefined
let lastCommit = 0

const shown = computed(() => (dragging.value ? live.value : props.value))
const progress = computed(() => (shown.value - props.min) / (props.max - props.min))

watch(() => props.value, (value) => {
    if (pending === null) live.value = value
})

const commit = () => {
    scheduled = false
    timer = undefined
    if (pending === null) return
    const value = pending
    pending = null
    lastCommit = performance.now()
    if (value !== props.value) emit('change', value)
    if (!dragging.value) live.value = props.value
}

// Let the slider paint first, then update the card and shop in a separate task so dragging stays responsive.
const schedule = (immediate = false) => {
    if (scheduled && !immediate) return
    scheduled = true
    clearTimeout(timer)
    requestAnimationFrame(() => {
        timer = setTimeout(commit, immediate ? 0 : Math.max(0, COMMIT_INTERVAL_MS - (performance.now() - lastCommit)))
    })
}

const onInput = (event: Event) => {
    const input = event.target as HTMLInputElement
    const value = Math.min(Number(input.value), Math.max(props.limit, props.value))
    if (Number(input.value) !== value) input.value = String(value)
    dragging.value = true
    live.value = value
    pending = value
    schedule()
}

const onRelease = () => {
    dragging.value = false
    if (pending !== null) schedule(true)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
    <div class="attr">
        <div class="attr__label">
            <span class="attr__code">{{ code }}</span>
            <span class="attr__name">{{ name }}</span>
        </div>
        <span class="attr__value num" aria-hidden="true">{{ shown }}</span>
        <div class="attr__controls">
            <button class="attr__step" type="button" :aria-label="`Lower ${name}`" :disabled="value <= min" @click="emit('change', value - 1)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" /></svg>
            </button>
            <input
                class="attr__slider"
                type="range"
                :min="min"
                :max="max"
                step="1"
                :value="shown"
                :aria-label="`${name}, ${shown}`"
                :style="{ '--progress': progress }"
                @input="onInput"
                @change="onRelease"
                @pointerup="onRelease"
                @blur="onRelease"
            />
            <button class="attr__step" type="button" :aria-label="`Raise ${name}${nextCost ? ` for ${nextCost} points` : ''}`" :disabled="value >= max || !affordable" @click="emit('change', value + 1)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" /></svg>
            </button>
        </div>
        <span class="attr__cost" :class="{ 'is-blocked': !affordable && value < max }" :title="value >= max ? undefined : `Next point costs ${nextCost} PP`">{{ value >= max ? 'Max' : `+1 · ${nextCost} PP` }}</span>
    </div>
</template>

<style scoped>
.attr {
    display: grid;
    grid-template-columns: minmax(118px, 0.9fr) minmax(0, 2fr) 3ch 64px;
    grid-template-areas: 'label controls value cost';
    align-items: center;
    gap: var(--space-3);
    min-height: 52px;
    padding-block: var(--space-1);
    border-bottom: 1px solid var(--c-line);
}

.attr__label {
    grid-area: label;
    display: grid;
    min-width: 0;
}

.attr__code {
    font-size: 0.8125rem;
    font-weight: 800;
    letter-spacing: 0.04em;
}

.attr__name {
    overflow: hidden;
    font-size: 0.75rem;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--c-text-muted);
}

.attr__value {
    grid-area: value;
    font-size: 1.375rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    text-align: right;
}

.attr__controls {
    grid-area: controls;
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) 32px;
    align-items: center;
    gap: var(--space-2);
}

.attr__step {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: none;
    color: var(--c-text);
    cursor: pointer;
}

.attr__step:hover:not(:disabled) {
    border-color: var(--c-line-strong);
}

.attr__step:disabled {
    color: var(--c-text-faint);
    cursor: default;
}

.attr__step:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.attr__step svg {
    width: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
}

.attr__slider {
    width: 100%;
    height: 32px;
    margin: 0;
    background: transparent;
    appearance: none;
    cursor: pointer;
    touch-action: pan-y;
}

.attr__slider::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(90deg, var(--c-accent) calc(var(--progress) * 100%), var(--c-line-strong) 0);
}

.attr__slider::-moz-range-track {
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(90deg, var(--c-accent) calc(var(--progress) * 100%), var(--c-line-strong) 0);
}

.attr__slider::-webkit-slider-thumb {
    width: 18px;
    height: 18px;
    margin-top: -7px;
    border: 0;
    border-radius: 50%;
    background: var(--c-text);
    appearance: none;
}

.attr__slider::-moz-range-thumb {
    width: 18px;
    height: 18px;
    border: 0;
    border-radius: 50%;
    background: var(--c-text);
}

.attr__slider:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
    border-radius: 4px;
}

.attr__cost {
    grid-area: cost;
    font-size: 0.6875rem;
    font-weight: 700;
    text-align: right;
    white-space: nowrap;
    color: var(--c-text-muted);
}

.attr__cost.is-blocked {
    color: var(--c-danger);
}

@media (max-width: 560px) {
    .attr {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-areas:
            'label value'
            'controls controls'
            'cost cost';
        gap: 2px var(--space-3);
        padding-block: var(--space-2);
    }

    .attr__label {
        display: flex;
        align-items: baseline;
        gap: var(--space-2);
    }

    .attr__cost {
        text-align: left;
    }
}
</style>
