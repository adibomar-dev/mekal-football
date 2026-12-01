<script setup lang="ts">
import { CARD_FILL_MASK, CARD_PATH, CARD_VIEWBOX } from '@/components/cards/cardShape'
</script>

<template>
    <div class="ghost shimmer" :style="{ '--ghost-mask': CARD_FILL_MASK }" aria-hidden="true">
        <svg :viewBox="`0 0 ${CARD_VIEWBOX.width} ${CARD_VIEWBOX.height}`" preserveAspectRatio="none">
            <path class="ghost__edge" :d="CARD_PATH" />
            <rect x="38" y="92" width="70" height="52" rx="5" />
            <rect x="38" y="154" width="42" height="16" rx="3" />
            <rect x="262" y="96" width="60" height="26" rx="4" />
            <rect x="90" y="450" width="180" height="30" rx="5" />
        </svg>
    </div>
</template>

<style scoped>
.ghost {
    --w: var(--card-width);

    position: relative;
    width: var(--w);
    aspect-ratio: 360 / 540;
    background: var(--c-surface);
    -webkit-mask: var(--ghost-mask) center / 100% 100% no-repeat;
    mask: var(--ghost-mask) center / 100% 100% no-repeat;
}

.ghost svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
}

.ghost__edge {
    fill: none;
    stroke: var(--c-line-strong);
    stroke-width: 6;
}

.ghost rect {
    fill: var(--c-surface-raised);
}
</style>
