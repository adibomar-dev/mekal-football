<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Minus, Plus } from 'lucide-vue-next'
import { strengthTier } from '@/utils/squadAnalysis'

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
const tier = computed(() => strengthTier(shown.value))
const atMax = computed(() => props.value >= props.max)
const costLabel = computed(() => (atMax.value ? 'Max' : props.affordable ? `+1 · ${props.nextCost} PP` : `Needs ${props.nextCost} PP`))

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
    <div class="attr" :class="`is-${tier}`">
        <div class="attr__label">
            <span class="attr__name">{{ name }}</span>
            <span class="attr__code">{{ code }}</span>
        </div>
        <span class="attr__value num" aria-hidden="true">{{ shown }}</span>
        <div class="attr__controls">
            <button class="attr__step" type="button" :aria-label="`Lower ${name}`" :disabled="value <= min" @click="emit('change', value - 1)">
                <Minus :size="16" :stroke-width="2.5" aria-hidden="true" />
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
                <Plus :size="16" :stroke-width="2.5" aria-hidden="true" />
            </button>
        </div>
        <span class="attr__cost" :class="{ 'is-blocked': !affordable && !atMax }" :title="atMax ? undefined : `The next point costs ${nextCost} PP`">{{ costLabel }}</span>
    </div>
</template>

<style scoped>
.attr {
    --tone: var(--c-text);

    display: grid;
    grid-template-columns: minmax(104px, 0.8fr) minmax(0, 2fr) 3ch 76px;
    grid-template-areas: 'label controls value cost';
    align-items: center;
    gap: var(--space-3);
    min-height: 56px;
    padding-block: var(--space-1);
    border-bottom: 1px solid var(--c-line);
}

.attr.is-elite { --tone: var(--fit-good); }
.attr.is-strong { --tone: var(--fit-close); }
.attr.is-weak { --tone: var(--c-text-muted); }

.attr__label {
    grid-area: label;
    display: grid;
    min-width: 0;
}

.attr__name {
    overflow: hidden;
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.attr__code {
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: var(--c-text-muted);
}

.attr__value {
    grid-area: value;
    font-size: 1.5rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    text-align: right;
    color: var(--tone);
}

.attr__controls {
    grid-area: controls;
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr) 36px;
    align-items: center;
    gap: var(--space-2);
}

.attr__step {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-sm);
    background: var(--c-surface-sunken);
    color: var(--c-text);
    cursor: pointer;
}

.attr__step:hover:not(:disabled) {
    border-color: var(--c-text-muted);
}

.attr__step:disabled {
    border-color: var(--c-line);
    background: none;
    color: var(--c-text-faint);
    cursor: default;
}

.attr__step:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.attr__slider {
    width: 100%;
    height: 36px;
    margin: 0;
    background: transparent;
    appearance: none;
    cursor: pointer;
    touch-action: pan-y;
}

.attr__slider::-webkit-slider-runnable-track {
    height: 6px;
    border-radius: 3px;
    background: linear-gradient(90deg, var(--c-accent) calc(var(--progress) * 100%), var(--c-line-strong) 0);
}

.attr__slider::-moz-range-track {
    height: 6px;
    border-radius: 3px;
    background: linear-gradient(90deg, var(--c-accent) calc(var(--progress) * 100%), var(--c-line-strong) 0);
}

.attr__slider::-webkit-slider-thumb {
    width: 20px;
    height: 20px;
    margin-top: -7px;
    border: 3px solid var(--c-canvas);
    border-radius: 50%;
    background: var(--c-text);
    box-shadow: 0 0 0 1px var(--c-line-strong);
    appearance: none;
}

.attr__slider::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border: 3px solid var(--c-canvas);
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
    font-size: 0.75rem;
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
        grid-template-columns: minmax(0, 1fr) auto auto;
        grid-template-areas:
            'label cost value'
            'controls controls controls';
        gap: 2px var(--space-3);
        padding-block: var(--space-2);
    }

    .attr__label {
        display: flex;
        align-items: baseline;
        gap: var(--space-2);
    }

    .attr__controls {
        grid-template-columns: 40px minmax(0, 1fr) 40px;
    }

    .attr__step {
        width: 40px;
        height: 40px;
    }
}
</style>
