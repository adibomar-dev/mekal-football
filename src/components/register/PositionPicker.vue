<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { positionSpot } from '@/data/formations'
import { POSITION_NAMES, POSITIONS, type Position } from '@/types/player'

const props = defineProps<{ primary: Position | null; secondary: readonly Position[]; maxSecondary: number }>()
const emit = defineEmits<{ primary: [position: Position]; secondary: [position: Position] }>()

const mode = ref<'primary' | 'secondary'>('primary')

const keeper = computed(() => props.primary === 'GK')
const full = computed(() => props.secondary.length >= props.maxSecondary)
const secondaryLocked = computed(() => !props.primary || keeper.value)

const markers = computed(() =>
    POSITIONS.map((position) => {
        const { x, y } = positionSpot(position)
        const role = position === props.primary ? 'primary' : props.secondary.includes(position) ? 'secondary' : 'idle'
        const unavailable = mode.value === 'secondary' && role === 'idle' && (secondaryLocked.value || position === 'GK' || full.value)
        return { position, role, left: 100 - y, top: x, unavailable }
    })
)

const hint = computed(() => {
    if (mode.value === 'primary') return props.primary ? `${POSITION_NAMES[props.primary]}. Tap another position to change it.` : 'Tap the position you play most.'
    if (!props.primary) return 'Choose your primary position first.'
    if (keeper.value) return 'Goalkeepers have one position.'
    if (full.value) return `Maximum of ${props.maxSecondary} reached. Tap one to remove it.`
    return `Pick up to ${props.maxSecondary} positions you can also play.`
})

const pick = (position: Position, unavailable: boolean) => {
    if (mode.value === 'primary') return emit('primary', position)
    if (unavailable || position === props.primary) return
    emit('secondary', position)
}

watch(() => props.primary, (next, previous) => {
    if (next && !previous && next !== 'GK') mode.value = 'secondary'
    if (next === 'GK') mode.value = 'primary'
})
</script>

<template>
    <div class="picker">
        <div class="picker__modes" role="tablist" aria-label="Position type">
            <button type="button" role="tab" :aria-selected="mode === 'primary'" @click="mode = 'primary'">
                Primary <span class="picker__value">{{ primary ?? '—' }}</span>
            </button>
            <button type="button" role="tab" :aria-selected="mode === 'secondary'" :disabled="secondaryLocked" @click="mode = 'secondary'">
                Secondary <span class="picker__value num">{{ secondary.length }}/{{ maxSecondary }}</span>
            </button>
        </div>

        <div class="picker__pitch">
            <svg class="picker__lines" viewBox="0 0 125 80" preserveAspectRatio="none" fill="none" aria-hidden="true">
                <rect x="1" y="1" width="123" height="78" rx="1.5" />
                <line x1="62.5" y1="1" x2="62.5" y2="79" />
                <ellipse cx="62.5" cy="40" rx="9" ry="9" />
                <rect x="1" y="20" width="16" height="40" />
                <rect x="108" y="20" width="16" height="40" />
            </svg>
            <button
                v-for="marker in markers"
                :key="marker.position"
                type="button"
                class="picker__marker"
                :class="[`is-${marker.role}`, { 'is-unavailable': marker.unavailable }]"
                :style="{ left: `${marker.left}%`, top: `${marker.top}%` }"
                :aria-disabled="marker.unavailable || undefined"
                :aria-pressed="marker.role !== 'idle'"
                :aria-label="`${POSITION_NAMES[marker.position]}${marker.role === 'primary' ? ', primary position' : marker.role === 'secondary' ? ', secondary position' : ''}`"
                @click="pick(marker.position, marker.unavailable)"
            >
                {{ marker.position }}
            </button>
        </div>

        <div class="picker__foot">
            <p class="picker__hint" aria-live="polite">{{ hint }}</p>
            <p class="picker__legend" aria-hidden="true">
                <span><i class="is-primary" />Primary</span>
                <span><i class="is-secondary" />Secondary</span>
            </p>
        </div>
    </div>
</template>

<style scoped>
.picker {
    display: grid;
    gap: var(--space-3);
    max-width: 520px;
}

.picker__modes {
    display: flex;
    gap: var(--space-5);
    border-bottom: 1px solid var(--c-line);
}

.picker__modes button {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    min-height: 40px;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.picker__modes button[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.picker__modes button:disabled {
    color: var(--c-text-faint);
    cursor: default;
}

.picker__modes button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.picker__value {
    color: var(--c-accent);
}

.picker__pitch {
    position: relative;
    aspect-ratio: 125 / 80;
    border-radius: 8px;
    background: linear-gradient(180deg, #0f2a1f, #0b1f17);
}

.picker__lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    stroke: rgb(248 250 252 / 0.16);
    stroke-width: 0.5;
}

.picker__marker {
    position: absolute;
    display: grid;
    place-items: center;
    width: 44px;
    height: 32px;
    border: 1px solid rgb(248 250 252 / 0.28);
    border-radius: 6px;
    background: rgb(9 11 14 / 0.72);
    color: var(--c-text);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.02em;
    translate: -50% -50%;
    cursor: pointer;
    transition: background var(--dur-fast), border-color var(--dur-fast), color var(--dur-fast);
}

.picker__marker:hover {
    border-color: var(--c-text);
}

.picker__marker:focus-visible {
    outline: 2px solid var(--c-text);
    outline-offset: 2px;
}

.picker__marker.is-primary {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.picker__marker.is-secondary {
    border: 2px solid var(--c-accent);
    background: rgb(9 11 14 / 0.85);
    color: var(--c-accent);
}

.picker__marker.is-unavailable {
    border-color: rgb(248 250 252 / 0.1);
    color: var(--c-text-faint);
    cursor: not-allowed;
}

.picker__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
}

.picker__hint {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.picker__legend {
    display: flex;
    gap: var(--space-3);
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.picker__legend span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.picker__legend i {
    width: 12px;
    height: 9px;
    border-radius: 2px;
}

.picker__legend .is-primary {
    background: var(--c-accent);
}

.picker__legend .is-secondary {
    border: 1.5px solid var(--c-accent);
}

@media (prefers-reduced-motion: reduce) {
    .picker__marker {
        transition: none;
    }
}
</style>
