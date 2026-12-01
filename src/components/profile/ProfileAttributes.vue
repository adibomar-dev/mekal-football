<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRevealTween } from '@/composables/useRevealTween'
import { ATTRIBUTES, type Player } from '@/types/player'
import { statLabels, statNames } from '@/utils/playerRating'

const props = defineProps<{ player: Player }>()

const SIZE = 260
const CENTER = SIZE / 2
const RADIUS = 92
const RINGS = [0.25, 0.5, 0.75, 1]

const root = ref<HTMLElement | null>(null)
const progress = useRevealTween(root)

const point = (index: number, ratio: number) => {
    const angle = (Math.PI / 3) * index - Math.PI / 2
    return { x: CENTER + Math.cos(angle) * RADIUS * ratio, y: CENTER + Math.sin(angle) * RADIUS * ratio }
}

const polygon = (ratios: number[]) => ratios.map((ratio, index) => point(index, ratio)).map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

const stats = computed(() => {
    const labels = statLabels(props.player.position)
    const names = statNames(props.player.position)
    const values = ATTRIBUTES.map((key) => props.player.attributes[key])
    const ranked = [...values].sort((a, b) => b - a)
    return ATTRIBUTES.map((key, index) => ({ key, label: labels[key], name: names[key], value: values[index]!, top: values[index]! >= ranked[1]!, anchor: point(index, 1.22) }))
})

const shown = (value: number) => Math.round(value * progress.value)
const shape = computed(() => polygon(stats.value.map((stat) => (stat.value / 99) * progress.value)))
const vertices = computed(() => stats.value.map((stat, index) => ({ key: stat.key, top: stat.top, ...point(index, (stat.value / 99) * progress.value) })))
const rings = RINGS.map((ratio) => polygon(ATTRIBUTES.map(() => ratio)))
const axes = ATTRIBUTES.map((_, index) => point(index, 1))
const summary = computed(() => stats.value.map((stat) => `${stat.name} ${stat.value}`).join(', '))
</script>

<template>
    <div ref="root" class="attrs" role="img" :aria-label="`Attributes: ${summary}`">
        <svg class="attrs__radar" :viewBox="`0 0 ${SIZE} ${SIZE}`" aria-hidden="true">
            <polygon v-for="(ring, index) in rings" :key="index" class="attrs__ring" :points="ring" />
            <line v-for="(axis, index) in axes" :key="`a-${index}`" class="attrs__axis" :x1="CENTER" :y1="CENTER" :x2="axis.x" :y2="axis.y" />
            <polygon class="attrs__shape" :points="shape" />
            <circle v-for="vertex in vertices" :key="vertex.key" class="attrs__vertex" :class="{ 'is-top': vertex.top }" :cx="vertex.x" :cy="vertex.y" r="3" />
            <text v-for="stat in stats" :key="stat.key" class="attrs__label" :class="{ 'is-top': stat.top }" :x="stat.anchor.x" :y="stat.anchor.y" text-anchor="middle" dominant-baseline="middle">{{ stat.label }}</text>
        </svg>

        <ul class="attrs__list" aria-hidden="true">
            <li v-for="stat in stats" :key="stat.key" class="attrs__stat" :class="{ 'is-top': stat.top }">
                <span class="attrs__code">{{ stat.label }}</span>
                <span class="attrs__name">{{ stat.name }}</span>
                <span class="attrs__value num">{{ shown(stat.value) }}</span>
                <span class="attrs__track"><span class="attrs__fill" :style="{ transform: `scaleX(${(stat.value / 99) * progress})` }" /></span>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.attrs {
    display: grid;
    grid-template-columns: minmax(180px, 240px) minmax(0, 1fr);
    align-items: center;
    gap: var(--space-5) clamp(20px, 3vw, 40px);
}

.attrs__radar {
    width: 100%;
    overflow: visible;
}

.attrs__ring {
    fill: none;
    stroke: var(--c-line);
}

.attrs__ring:last-of-type {
    stroke: var(--c-line-strong);
}

.attrs__axis {
    stroke: var(--c-line);
}

.attrs__shape {
    fill: rgb(245 163 11 / 0.16);
    stroke: var(--c-accent);
    stroke-width: 2;
    stroke-linejoin: round;
}

.attrs__vertex {
    fill: var(--c-canvas);
    stroke: var(--c-accent);
    stroke-width: 1.5;
}

.attrs__vertex.is-top {
    fill: var(--c-accent);
}

.attrs__label {
    font-size: 12px;
    font-weight: 650;
    letter-spacing: 0.08em;
    fill: var(--c-text-muted);
}

.attrs__label.is-top {
    fill: var(--c-accent);
}

.attrs__list {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
}

.attrs__stat {
    display: grid;
    grid-template-columns: 2.6em minmax(0, 1fr) auto;
    align-items: baseline;
    row-gap: 5px;
    column-gap: var(--space-2);
}

.attrs__code {
    font-size: 0.75rem;
    font-weight: 750;
    letter-spacing: 0.08em;
}

.attrs__name {
    font-size: 0.8125rem;
    color: var(--c-text-muted);
}

.attrs__value {
    font-size: 1.375rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    font-variant-numeric: tabular-nums;
}

.attrs__stat.is-top .attrs__value {
    color: var(--c-accent);
}

.attrs__track {
    grid-column: 1 / -1;
    height: 3px;
    overflow: hidden;
    background: var(--c-surface-raised);
}

.attrs__fill {
    display: block;
    height: 100%;
    background: rgb(248 250 252 / 0.5);
    transform-origin: left;
}

.attrs__stat.is-top .attrs__fill {
    background: var(--c-accent);
}

@media (max-width: 560px) {
    .attrs {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
    }

    .attrs__radar {
        width: min(100%, 230px);
    }

    .attrs__list {
        width: 100%;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-3) var(--space-5);
    }

    .attrs__name {
        display: none;
    }
}
</style>
