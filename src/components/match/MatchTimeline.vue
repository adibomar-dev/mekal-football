<script setup lang="ts">
import { computed } from 'vue'
import { matchFraction } from '@/match/matchClock'

// Match progress (0' → 90') with real key moments only. Goals that have a highlight window can be replayed.
export interface TimelineMarker {
    id: number
    t: number
    type: 'goal' | 'substitution' | 'red_card'
    side: 'home' | 'away' | null
    title: string
    replayable: boolean
}

const props = defineProps<{ time: number; markers: TimelineMarker[]; homeColour?: string; awayColour?: string }>()
const emit = defineEmits<{ replay: [id: number] }>()

const progress = computed(() => matchFraction(props.time))
const placed = computed(() => props.markers.map((marker) => ({ ...marker, at: matchFraction(marker.t) })))
</script>

<template>
    <div class="timeline" aria-label="Match progress">
        <span class="timeline__label is-start num">0'</span>
        <div class="timeline__track">
            <span class="timeline__fill" :style="{ transform: `scaleX(${progress})` }" aria-hidden="true" />
            <span class="timeline__half" aria-hidden="true" />
            <span class="timeline__knob" :style="{ left: `${progress * 100}%` }" aria-hidden="true" />
            <template v-for="marker in placed" :key="marker.id">
                <component
                    :is="marker.replayable ? 'button' : 'span'"
                    class="timeline__mark"
                    :class="[`is-${marker.type}`, `is-${marker.side ?? 'neutral'}`]"
                    :style="{ left: `${marker.at * 100}%`, '--team': marker.side === 'away' ? awayColour : homeColour }"
                    :title="marker.replayable ? `${marker.title} · replay` : marker.title"
                    v-bind="marker.replayable ? { type: 'button', 'aria-label': `Replay: ${marker.title}` } : {}"
                    @click="marker.replayable && emit('replay', marker.id)"
                >
                    <svg v-if="marker.type === 'goal'" viewBox="0 0 16 16" aria-hidden="true">
                        <circle cx="8" cy="8" r="7" fill="#fff" stroke="var(--team, #222)" stroke-width="2" />
                        <path d="M8 4.6 10.9 6.7 9.8 10.1H6.2L5.1 6.7z" fill="#1a1a1a" />
                    </svg>
                </component>
            </template>
        </div>
        <span class="timeline__label num">90'</span>
        <span class="timeline__mid num" aria-hidden="true">45'</span>
    </div>
</template>

<style scoped>
.timeline {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    padding: 10px var(--space-4) 14px;
    border-top: 1px solid var(--c-line);
    background: var(--c-surface-sunken);
}

.timeline__label,
.timeline__mid {
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-text-faint);
}

.timeline__mid {
    position: absolute;
    bottom: 0;
    left: 50%;
    transform: translateX(-50%);
}

.timeline__track {
    position: relative;
    height: 4px;
    border-radius: 2px;
    background: var(--c-line-strong);
}

.timeline__fill {
    position: absolute;
    inset: 0;
    border-radius: 2px;
    background: var(--c-accent);
    transform-origin: left;
}

.timeline__half {
    position: absolute;
    top: -4px;
    bottom: -4px;
    left: 50%;
    width: 1px;
    background: var(--c-text-faint);
}

.timeline__knob {
    position: absolute;
    top: 50%;
    width: 12px;
    height: 12px;
    border: 2px solid var(--c-canvas);
    border-radius: 50%;
    background: var(--c-accent);
    transform: translate(-50%, -50%);
}

.timeline__mark {
    position: absolute;
    top: 50%;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    padding: 0;
    border: 0;
    background: none;
    transform: translate(-50%, -50%);
}

.timeline__mark svg {
    width: 16px;
    height: 16px;
}

button.timeline__mark {
    cursor: pointer;
}

button.timeline__mark:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
    border-radius: 50%;
}

.timeline__mark.is-substitution::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--c-text-muted);
}

.timeline__mark.is-red_card::before {
    content: '';
    width: 6px;
    height: 9px;
    border-radius: 1px;
    background: var(--c-danger);
}
</style>
