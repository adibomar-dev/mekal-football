<script setup lang="ts">
import FormationSlot from '@/components/xi/FormationSlot.vue'
import type { FormationSlot as Slot } from '@/data/formations'
import type { Player } from '@/types/player'
import type { Assessment } from '@/utils/positionFit'
import crest from '@/assets/mekal-crest.png'

interface Entry {
    slot: Slot
    player: Player | null
    assessment: Assessment | null
}

defineProps<{ entries: Entry[]; captainId: string | null; selectedSlot?: string | null; swapSlot?: string | null; readonly?: boolean }>()
const emit = defineEmits<{ select: [slotId: string] }>()
</script>

<template>
    <div class="pitch" :class="{ 'pitch--readonly': readonly }">
        <div class="pitch__grass" aria-hidden="true" />
        <svg class="pitch__lines" viewBox="0 0 100 125" preserveAspectRatio="none" fill="none" aria-hidden="true">
            <rect x="3" y="3" width="94" height="119" />
            <line x1="3" y1="62.5" x2="97" y2="62.5" />
            <ellipse cx="50" cy="62.5" rx="12" ry="9.6" />
            <rect x="24" y="3" width="52" height="19" />
            <rect x="37" y="3" width="26" height="7" />
            <rect x="24" y="103" width="52" height="19" />
            <rect x="37" y="115" width="26" height="7" />
            <path d="M40 22a10 8 0 0 0 20 0M40 103a10 8 0 0 1 20 0" />
        </svg>
        <img class="pitch__crest" :src="crest" alt="" width="437" height="457" aria-hidden="true" />

        <TransitionGroup name="slot" tag="div" class="pitch__slots">
            <div
                v-for="entry in entries"
                :key="entry.player ? `p-${entry.player.id}` : `s-${entry.slot.id}`"
                class="pitch__slot"
                :style="{ '--x': entry.slot.x, '--y': entry.slot.y }"
            >
                <FormationSlot
                    :position="entry.slot.position"
                    :player="entry.player"
                    :assessment="entry.assessment"
                    :drop-key="readonly ? undefined : `slot:${entry.slot.id}`"
                    :captain="!!entry.player && entry.player.id === captainId"
                    :selected="selectedSlot === entry.slot.id"
                    :swapping="!!swapSlot && swapSlot !== entry.slot.id"
                    :readonly="readonly"
                    @select="emit('select', entry.slot.id)"
                />
            </div>
        </TransitionGroup>
    </div>
</template>

<style scoped>
.pitch {
    --card: 12cqw;

    position: relative;
    container-type: size;
    width: 100%;
    aspect-ratio: 4 / 5;
    overflow: hidden;
    border-radius: 4px;
    background: linear-gradient(180deg, #121a17, #0c1210);
    isolation: isolate;
}

.pitch__grass {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(180deg, rgb(130 170 140 / 0.035) 0 10cqh, transparent 10cqh 20cqh);
}

.pitch__lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    stroke: rgb(220 235 225 / 0.14);
    stroke-width: 1.2;
}

.pitch__lines * {
    vector-effect: non-scaling-stroke;
}

.pitch__crest {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 46cqw;
    height: auto;
    translate: -50% -50%;
    filter: grayscale(1);
    opacity: 0.05;
}

.pitch__slots {
    position: absolute;
    inset: 0;
}

.pitch__slot {
    position: absolute;
    left: 0;
    top: 0;
    width: var(--card);
    transform: translate(calc(var(--x) * 1cqw - 50%), calc(var(--y) * 1cqh - 50%));
    transition: transform 450ms var(--ease-out);
}

.slot-enter-from,
.slot-leave-to {
    opacity: 0;
}

.slot-enter-active,
.slot-leave-active {
    transition: opacity 240ms var(--ease-out), transform 450ms var(--ease-out);
}

@media (max-width: 760px) {
    .pitch:not(.pitch--readonly) {
        --card: 15cqw;

        aspect-ratio: 0.66;
    }
}

@media (prefers-reduced-motion: reduce) {
    .pitch__slot,
    .slot-enter-active,
    .slot-leave-active {
        transition: none;
    }
}
</style>
