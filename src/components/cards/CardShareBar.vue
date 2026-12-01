<script setup lang="ts">
import { computed } from 'vue'
import type { Player } from '@/types/player'
import { useCardShare } from '@/composables/useCardShare'

const props = defineProps<{ player: Player; target: HTMLElement | null }>()

const { state, message, downloadCard, shareProfile } = useCardShare()

const busy = computed(() => state.value === 'working')

const onDownload = () => downloadCard(props.target, props.player)
const onShare = () => shareProfile(props.player)
</script>

<template>
    <div class="share">
        <button class="btn btn--primary" type="button" :disabled="busy" @click="onDownload">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19.5h14" /></svg>
            Download card
        </button>
        <button class="btn btn--secondary" type="button" :disabled="busy" @click="onShare">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4M18 5a2.5 2.5 0 1 1 0 .01M6 12a2.5 2.5 0 1 1 0 .01M18 19a2.5 2.5 0 1 1 0 .01" /></svg>
            Share profile
        </button>
        <p class="share__status" :data-state="state" role="status" aria-live="polite">{{ state === 'working' ? 'Rendering…' : state === 'idle' ? '' : message }}</p>
    </div>
</template>

<style scoped>
.share {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
}

.share .btn {
    gap: 8px;
}

.share .btn svg {
    width: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.share .btn:disabled {
    opacity: 0.6;
    cursor: progress;
}

.share__status {
    flex-basis: 100%;
    min-height: 1.4em;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.share__status[data-state='done'] {
    color: var(--c-pitch);
}

.share__status[data-state='error'] {
    color: var(--c-danger);
}
</style>
