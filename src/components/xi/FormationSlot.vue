<script setup lang="ts">
import { computed } from 'vue'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import type { Player, Position } from '@/types/player'
import { describeAssessment, FIT_LABEL, FIT_TONE, type Assessment } from '@/utils/positionFit'
import { CARD_PATH, CARD_VIEWBOX } from '@/components/cards/cardShape'
import { useSquadDrag, type DropKey } from '@/composables/useSquadDrag'

const props = defineProps<{ position: Position | null; player: Player | null; assessment?: Assessment | null; captain: boolean; selected: boolean; swapping: boolean; readonly?: boolean; caption?: string; dropKey?: DropKey }>()
const emit = defineEmits<{ select: [] }>()

const drag = props.readonly ? null : useSquadDrag()

const dragging = computed(() => Boolean(drag?.state.value))
const isOver = computed(() => Boolean(props.dropKey) && drag?.state.value?.over === props.dropKey)
const isSource = computed(() => Boolean(props.player) && drag?.state.value?.playerId === props.player?.id)
const projection = computed(() => (props.dropKey && dragging.value && !isSource.value ? drag?.projectionFor(props.dropKey) ?? null : null))

const viewBox = `0 0 ${CARD_VIEWBOX.width} ${CARD_VIEWBOX.height}`
const shortName = computed(() => props.player?.nickname ?? props.player?.name.split(' ')[0] ?? '')
const spot = computed(() => props.caption ?? props.position ?? '')
const tone = computed(() => (props.assessment ? FIT_TONE[props.assessment.fit] : null))
const tooltip = computed(() => (props.assessment ? `${FIT_LABEL[props.assessment.fit]} · ${describeAssessment(props.assessment)}` : undefined))
const label = computed(() => {
    if (!props.player) return `Empty ${spot.value} spot. Choose a player`
    const role = props.position ? `playing ${props.position}` : spot.value
    const rating = props.assessment ? `${props.assessment.effective} effective, ${props.assessment.base} base` : `${props.player.overall}`
    return `${props.player.name}, ${rating} ${props.player.position}, ${role}. ${props.assessment ? FIT_LABEL[props.assessment.fit] : ''}${props.captain ? '. Captain' : ''}`
})
</script>

<template>
    <component
        :is="readonly ? 'div' : 'button'"
        class="slot"
        :class="{ 'is-selected': selected, 'is-swapping': swapping, 'is-empty': !player, 'is-drop-target': dragging && !isSource, 'is-over': isOver, 'is-source': isSource }"
        :data-drop="readonly ? undefined : dropKey"
        :data-drag-player="readonly || !player ? undefined : player.id"
        :type="readonly ? undefined : 'button'"
        :aria-label="readonly ? undefined : label"
        :title="tooltip"
        :aria-pressed="readonly ? undefined : selected"
        @click="!readonly && emit('select')"
    >
        <template v-if="player">
            <PlayerCard :player="player" variant="mini" :holo="false" :captain="captain" :label="shortName" :overall="assessment?.effective" />
            <span v-if="assessment && assessment.delta < 0 && !projection" class="slot__delta num" :class="`is-${tone}`" aria-hidden="true">{{ assessment.delta }}</span>
            <span v-if="tone" class="slot__fit" :class="`is-${tone}`" aria-hidden="true" />
        </template>
        <span v-else class="slot__empty" aria-hidden="true">
            <svg class="slot__outline" :viewBox="viewBox" preserveAspectRatio="none">
                <path :d="CARD_PATH" />
            </svg>
            <span class="slot__plus">+</span>
            <span class="slot__position">{{ spot }}</span>
        </span>
        <span v-if="projection" class="slot__projection num" :class="`is-${FIT_TONE[projection.fit]}`" aria-hidden="true">{{ projection.effective }}</span>
    </component>
</template>

<style scoped>
.slot {
    position: relative;
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
}

div.slot {
    cursor: default;
}

.slot :deep(.card) {
    --w: 100%;

    width: 100%;
    transition: transform var(--dur-fast) var(--ease-out);
}

.slot:hover :deep(.card),
.slot.is-selected :deep(.card) {
    transform: translateY(-3px);
}

.slot.is-selected::before {
    content: '';
    position: absolute;
    left: 50%;
    bottom: -12px;
    width: 0;
    height: 0;
    border-inline: 6px solid transparent;
    border-bottom: 7px solid var(--c-accent);
    translate: -50% 0;
}

.slot.is-selected:not(.is-empty)::after,
.slot.is-swapping:not(.is-empty)::after {
    content: '';
    position: absolute;
    inset: -4px;
    border: 2px solid var(--c-accent);
    border-radius: 14% 14% 30% 30% / 10% 10% 22% 22%;
    pointer-events: none;
}

.slot.is-swapping:not(.is-selected)::after {
    border-style: dashed;
    opacity: 0.6;
}

.slot__fit {
    position: absolute;
    left: 30%;
    right: 30%;
    bottom: -6px;
    height: 3px;
    border-radius: 2px;
}

.slot {
    touch-action: manipulation;
    -webkit-touch-callout: none;
    user-select: none;
}

.slot.is-source {
    opacity: 0.35;
}

.slot.is-over:not(.is-empty)::after {
    content: '';
    position: absolute;
    inset: -4px;
    border: 2px solid var(--c-text);
    border-radius: 14% 14% 30% 30% / 10% 10% 22% 22%;
    pointer-events: none;
}

.slot.is-over .slot__outline path {
    fill: rgb(248 250 252 / 0.12);
    stroke: var(--c-text);
    stroke-dasharray: none;
}

.slot__projection {
    position: absolute;
    top: -8px;
    left: 50%;
    z-index: 3;
    min-width: 26px;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--c-canvas);
    font-size: max(0.6em, 10px);
    font-weight: 800;
    line-height: 1.4;
    text-align: center;
    translate: -50% 0;
    pointer-events: none;
}

.slot__projection.is-good { color: var(--fit-good); }
.slot__projection.is-close { color: var(--fit-close); }
.slot__projection.is-okay { color: var(--fit-okay); }
.slot__projection.is-poor { color: var(--fit-poor); }
.slot__projection.is-bad { color: var(--fit-bad); }

.slot.is-over .slot__projection {
    background: var(--c-text);
    color: var(--c-canvas);
}

.slot__fit.is-good { background: var(--fit-good); }
.slot__fit.is-close { background: var(--fit-close); }
.slot__fit.is-okay { background: var(--fit-okay); }
.slot__fit.is-poor { background: var(--fit-poor); }
.slot__fit.is-bad { background: var(--fit-bad); }

.slot__delta {
    position: absolute;
    top: -6px;
    right: -6px;
    z-index: 2;
    min-width: 22px;
    padding: 1px 4px;
    border-radius: 999px;
    background: var(--c-canvas);
    box-shadow: 0 0 0 1px currentColor;
    font-size: max(0.55em, 9px);
    font-weight: 800;
    line-height: 1.3;
    text-align: center;
}

.slot__delta.is-close { color: var(--fit-close); }
.slot__delta.is-okay { color: var(--fit-okay); }
.slot__delta.is-poor { color: var(--fit-poor); }
.slot__delta.is-bad { color: var(--fit-bad); }

.slot__empty {
    position: relative;
    display: grid;
    place-items: center;
    align-content: center;
    gap: 2px;
    aspect-ratio: 2 / 3;
    color: rgb(248 250 252 / 0.55);
    transition: color var(--dur-fast);
}

.slot__outline {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
}

.slot__outline path {
    fill: rgb(9 11 14 / 0.45);
    stroke: rgb(248 250 252 / 0.3);
    stroke-width: 1.5;
    stroke-dasharray: 5 5;
    vector-effect: non-scaling-stroke;
    transition: stroke var(--dur-fast);
}

.slot:hover .slot__outline path {
    stroke: rgb(248 250 252 / 0.6);
}

.slot.is-selected .slot__outline path {
    fill: rgb(245 163 11 / 0.14);
}

.slot.is-selected .slot__outline path,
.slot.is-swapping .slot__outline path {
    stroke: var(--c-accent);
    stroke-dasharray: none;
    stroke-width: 2;
}

.slot.is-selected .slot__empty {
    color: var(--c-accent);
}

.slot__plus {
    position: relative;
    font-size: max(1.6em, 18px);
    font-weight: 300;
    line-height: 1;
}

.slot__position {
    position: relative;
    font-size: max(0.7em, 10px);
    font-weight: 750;
    letter-spacing: 0.08em;
}

@media (prefers-reduced-motion: reduce) {
    .slot :deep(.card) {
        transition: none;
    }
}
</style>
