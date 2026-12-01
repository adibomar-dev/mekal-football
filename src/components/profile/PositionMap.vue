<script setup lang="ts">
import { computed } from 'vue'
import { positionSpot } from '@/data/formations'
import { POSITION_NAMES, POSITIONS, type Position } from '@/types/player'

const props = defineProps<{ primary: Position; secondary: readonly Position[] }>()

const secondarySet = computed(() => new Set(props.secondary.filter((position) => position !== props.primary)))

const markers = computed(() =>
    POSITIONS.map((position) => {
        const { x, y } = positionSpot(position)
        const role = position === props.primary ? 'primary' : secondarySet.value.has(position) ? 'secondary' : 'idle'
        return { position, role, left: 100 - y, top: x }
    }).sort((a, b) => Number(a.role !== 'idle') - Number(b.role !== 'idle'))
)

const summary = computed(() => [props.primary, ...secondarySet.value].map((position) => POSITION_NAMES[position]).join(', '))
</script>

<template>
    <figure class="map">
        <div class="map__pitch" role="img" :aria-label="`Preferred positions: ${summary}`">
            <svg class="map__lines" viewBox="0 0 125 80" preserveAspectRatio="none" fill="none" aria-hidden="true">
                <rect x="1" y="1" width="123" height="78" rx="1.5" />
                <line x1="62.5" y1="1" x2="62.5" y2="79" />
                <ellipse cx="62.5" cy="40" rx="9" ry="9" />
                <rect x="1" y="20" width="16" height="40" />
                <rect x="1" y="31" width="6" height="18" />
                <rect x="108" y="20" width="16" height="40" />
                <rect x="118" y="31" width="6" height="18" />
            </svg>
            <span
                v-for="marker in markers"
                :key="marker.position"
                class="map__marker"
                :class="`is-${marker.role}`"
                :style="{ left: `${marker.left}%`, top: `${marker.top}%` }"
                aria-hidden="true"
            >
                <span v-if="marker.role !== 'idle'" class="map__code">{{ marker.position }}</span>
            </span>
        </div>
        <figcaption class="map__legend">
            <span class="map__key is-primary">{{ POSITION_NAMES[primary] }}</span>
            <span v-if="secondarySet.size" class="map__key">Also plays</span>
        </figcaption>
    </figure>
</template>

<style scoped>
.map {
    display: grid;
    gap: var(--space-3);
    width: 100%;
    margin: 0;
}

.map__pitch {
    position: relative;
    width: 100%;
    aspect-ratio: 125 / 80;
    border-radius: 4px;
    background:
        repeating-linear-gradient(90deg, rgb(130 170 140 / 0.025) 0 10%, transparent 10% 20%),
        #0f1513;
}

.map__lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    stroke: rgb(220 235 225 / 0.13);
    stroke-width: 1;
}

.map__lines * {
    vector-effect: non-scaling-stroke;
}

.map__marker {
    position: absolute;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: rgb(148 163 184 / 0.22);
    translate: -50% -50%;
}

.map__marker.is-primary,
.map__marker.is-secondary {
    width: 14px;
    height: 14px;
}

.map__marker.is-primary {
    z-index: 2;
    background: var(--c-accent);
}

.map__marker.is-secondary {
    z-index: 1;
    border: 2px solid var(--c-accent);
    background: var(--c-canvas);
}

.map__code {
    position: absolute;
    top: calc(100% + 3px);
    left: 50%;
    translate: -50% 0;
    font-size: 0.625rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: var(--c-text-muted);
}

.is-primary .map__code {
    color: var(--c-accent);
}

:global(.reveal:not(.is-revealed) .map__marker.is-primary),
:global(.reveal:not(.is-revealed) .map__marker.is-secondary) {
    opacity: 0;
    scale: 0.3;
}

:global(.reveal.is-revealed .map__marker.is-primary),
:global(.reveal.is-revealed .map__marker.is-secondary) {
    transition: opacity 300ms var(--ease-out) 200ms, scale 420ms cubic-bezier(0.34, 1.56, 0.64, 1) 200ms;
}

:global(.reveal.is-revealed .map__marker.is-secondary) {
    transition-delay: 320ms;
}

@media (prefers-reduced-motion: reduce) {
    :global(.reveal.is-revealed .map__marker.is-primary),
    :global(.reveal.is-revealed .map__marker.is-secondary) {
        transition: none;
    }
}

.map__legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.map__key {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.map__key::before {
    content: '';
    width: 8px;
    height: 8px;
    border: 1.5px solid var(--c-accent);
    border-radius: 50%;
}

.map__key.is-primary {
    color: var(--c-text);
}

.map__key.is-primary::before {
    background: var(--c-accent);
}
</style>
