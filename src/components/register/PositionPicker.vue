<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { POSITION_NAMES, POSITIONS, type Position } from '@/types/player'

const props = defineProps<{ primary: Position | null; secondary: readonly Position[]; maxSecondary: number }>()
const emit = defineEmits<{ primary: [position: Position]; secondary: [position: Position] }>()

/** Where each marker sits on this pitch (percent, attacking left to right). Spaced for tapping, display only. */
const SPOTS: Record<Position, { left: number; top: number }> = {
    GK: { left: 7, top: 50 },
    CB: { left: 21, top: 50 },
    LB: { left: 23, top: 15 },
    RB: { left: 23, top: 85 },
    LWB: { left: 37, top: 11 },
    RWB: { left: 37, top: 89 },
    CDM: { left: 36, top: 50 },
    CM: { left: 50, top: 50 },
    LM: { left: 52, top: 15 },
    RM: { left: 52, top: 85 },
    CAM: { left: 64, top: 50 },
    LW: { left: 76, top: 19 },
    RW: { left: 76, top: 81 },
    CF: { left: 78, top: 50 },
    ST: { left: 92, top: 50 }
}

const mode = ref<'primary' | 'secondary'>('primary')

const keeper = computed(() => props.primary === 'GK')
const full = computed(() => props.secondary.length >= props.maxSecondary)
const secondaryLocked = computed(() => !props.primary || keeper.value)

const markers = computed(() =>
    POSITIONS.map((position) => {
        const role = position === props.primary ? 'primary' : props.secondary.includes(position) ? 'secondary' : 'idle'
        const unavailable = mode.value === 'secondary' && role === 'idle' && (secondaryLocked.value || position === 'GK' || full.value)
        return { position, role, ...SPOTS[position], unavailable }
    })
)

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
        <div class="picker__modes" role="radiogroup" aria-label="Position type">
            <button class="picker__mode" type="button" role="radio" :aria-checked="mode === 'primary'" @click="mode = 'primary'">
                <span class="picker__mode-label">Main position</span>
                <span class="picker__mode-value">{{ primary ? POSITION_NAMES[primary] : '—' }}</span>
            </button>
            <button class="picker__mode" type="button" role="radio" :aria-checked="mode === 'secondary'" :disabled="secondaryLocked" @click="mode = 'secondary'">
                <span class="picker__mode-label">Also plays <span class="num">{{ secondary.length }}/{{ maxSecondary }}</span></span>
                <span class="picker__mode-value">{{ keeper ? 'Keepers stay in goal' : secondary.length ? secondary.join(', ') : '—' }}</span>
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
                :aria-label="`${POSITION_NAMES[marker.position]}${marker.role === 'primary' ? ', main position' : marker.role === 'secondary' ? ', also plays' : ''}`"
                :title="POSITION_NAMES[marker.position]"
                @click="pick(marker.position, marker.unavailable)"
            >
                {{ marker.position }}
            </button>
        </div>

        <ul v-if="secondary.length" class="picker__chosen" aria-label="Also plays">
            <li v-for="position in secondary" :key="position">
                <button type="button" class="picker__chip" :aria-label="`Remove ${POSITION_NAMES[position]}`" @click="emit('secondary', position)">
                    {{ position }}
                    <X :size="14" :stroke-width="2.5" aria-hidden="true" />
                </button>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.picker {
    display: grid;
    gap: var(--space-4);
}

.picker__modes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
}

.picker__mode {
    display: grid;
    gap: 2px;
    min-height: 56px;
    padding: var(--space-2) var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.picker__mode[aria-checked='true'] {
    background: var(--c-surface-raised);
}

.picker__mode:disabled {
    cursor: default;
    opacity: 0.5;
}

.picker__mode:focus-visible,
.picker__chip:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.picker__mode-label {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.picker__mode[aria-checked='true'] .picker__mode-label {
    color: var(--c-accent);
}

.picker__mode-value {
    overflow: hidden;
    font-size: 0.9375rem;
    font-weight: 700;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.picker__pitch {
    position: relative;
    aspect-ratio: 125 / 80;
    border-radius: var(--radius-md);
    background: linear-gradient(180deg, #0f2a1f, #0b1f17);
}

.picker__lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    stroke: rgb(248 250 252 / 0.14);
    stroke-width: 0.5;
}

.picker__marker {
    position: absolute;
    display: grid;
    place-items: center;
    width: 48px;
    height: 34px;
    border: 0;
    border-radius: var(--radius-sm);
    background: rgb(9 11 14 / 0.82);
    color: var(--c-text);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 800;
    letter-spacing: 0.02em;
    translate: -50% -50%;
    cursor: pointer;
    transition: background var(--dur-fast), color var(--dur-fast), box-shadow var(--dur-fast);
}

.picker__marker:hover {
    box-shadow: inset 0 0 0 1px rgb(248 250 252 / 0.5);
}

.picker__marker:focus-visible {
    outline: 2px solid var(--c-text);
    outline-offset: 2px;
}

.picker__marker.is-primary {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.picker__marker.is-secondary {
    box-shadow: inset 0 0 0 2px var(--c-accent);
    color: var(--c-accent);
}

.picker__marker.is-unavailable {
    background: rgb(9 11 14 / 0.5);
    color: var(--c-text-faint);
    cursor: not-allowed;
}

.picker__marker.is-unavailable:hover {
    box-shadow: none;
}

.picker__chosen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
}

.picker__chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 800;
    cursor: pointer;
}

.picker__chip:hover {
    background: rgb(245 163 11 / 0.24);
}

@media (max-width: 560px) {
    .picker__marker {
        width: 38px;
        height: 28px;
        font-size: 0.6875rem;
    }
}

@media (prefers-reduced-motion: reduce) {
    .picker__marker {
        transition: none;
    }
}
</style>
