<script setup lang="ts">
// A vertical tactical pitch (own goal at the bottom) with shirt markers placed at squad-builder slot coordinates.
export interface PitchMarker {
    id: string
    number: number
    name: string
    /** Position label under the name, e.g. "CAM". */
    label?: string
    /** Squad-builder coordinates: x 0–100 left → right, y 0–100 attacking end → own goal. */
    x: number
    y: number
    goalkeeper: boolean
    /** Optional emphasis: a changed position (accent) or a poor fit (warning). */
    tone?: 'changed' | 'warning' | null
    selected?: boolean
}

defineProps<{ markers: PitchMarker[]; colour?: string; keeperColour?: string; interactive?: boolean; compact?: boolean }>()
const emit = defineEmits<{ select: [id: string] }>()
</script>

<template>
    <div class="pitch" :class="{ 'is-compact': compact }">
        <svg class="pitch__lines" viewBox="0 0 68 105" preserveAspectRatio="none" aria-hidden="true">
            <rect x="1" y="1" width="66" height="103" />
            <line x1="1" y1="52.5" x2="67" y2="52.5" />
            <circle cx="34" cy="52.5" r="9.15" />
            <rect x="13.85" y="1" width="40.3" height="16.5" />
            <rect x="24.84" y="1" width="18.32" height="5.5" />
            <rect x="13.85" y="87.5" width="40.3" height="16.5" />
            <rect x="24.84" y="98.5" width="18.32" height="5.5" />
        </svg>
        <component
            :is="interactive ? 'button' : 'div'"
            v-for="marker in markers"
            :key="marker.id"
            class="pitch__player"
            :class="[marker.tone ? `is-${marker.tone}` : '', { 'is-selected': marker.selected }]"
            :style="{ left: `${4 + marker.x * 0.92}%`, top: `${4 + marker.y * 0.9}%` }"
            v-bind="interactive ? { type: 'button', 'aria-pressed': Boolean(marker.selected), 'aria-label': `${marker.name}${marker.label ? `, ${marker.label}` : ''}` } : {}"
            @click="interactive && emit('select', marker.id)"
        >
            <svg class="pitch__shirt" viewBox="0 0 32 30" aria-hidden="true">
                <path d="M10 2 4 5 0 12l5 3 2-3v16h18V12l2 3 5-3-4-7-6-3c-1 3-3 4-6 4s-5-1-6-4z" :fill="marker.goalkeeper ? keeperColour ?? '#facc15' : colour ?? '#6470a8'" />
                <text x="16" y="21" text-anchor="middle">{{ marker.number }}</text>
            </svg>
            <span class="pitch__name">{{ marker.name }}</span>
            <span v-if="marker.label" class="pitch__label">{{ marker.label }}</span>
        </component>
    </div>
</template>

<style scoped>
.pitch {
    position: relative;
    aspect-ratio: 68 / 80;
    width: 100%;
    max-height: 100%;
    margin: 0 auto;
    overflow: hidden;
    background: repeating-linear-gradient(180deg, #1f6b2e 0 7.5%, #237534 7.5% 15%);
}

.pitch__lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    fill: none;
    stroke: rgb(255 255 255 / 0.55);
    stroke-width: 0.35;
}

.pitch__player {
    position: absolute;
    display: grid;
    justify-items: center;
    gap: 1px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text);
    font: inherit;
    transform: translate(-50%, -50%);
}

button.pitch__player {
    cursor: pointer;
}

.pitch__shirt {
    width: 30px;
    height: 28px;
    filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.5));
}

.pitch__shirt text {
    fill: #fff;
    font-size: 11px;
    font-weight: 900;
    paint-order: stroke;
    stroke: rgb(0 0 0 / 0.55);
    stroke-width: 2px;
}

.pitch__name {
    max-width: 84px;
    padding: 1px 5px;
    overflow: hidden;
    border-radius: 3px;
    background: rgb(9 11 14 / 0.82);
    font-size: 0.6875rem;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.pitch__label {
    padding: 0 5px;
    border-radius: 3px;
    background: rgb(9 11 14 / 0.6);
    font-size: 0.625rem;
    font-weight: 800;
    color: var(--c-text-muted);
}

.pitch__player.is-changed .pitch__label {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.pitch__player.is-warning .pitch__label {
    background: var(--fit-poor);
    color: var(--c-on-accent);
}

.pitch__player.is-selected .pitch__shirt {
    filter: drop-shadow(0 0 4px var(--c-accent)) drop-shadow(0 0 2px var(--c-accent));
}

.pitch__player:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.pitch.is-compact .pitch__shirt {
    width: 24px;
    height: 22px;
}

.pitch.is-compact .pitch__name {
    font-size: 0.625rem;
}
</style>
