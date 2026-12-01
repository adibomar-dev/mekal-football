<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import type { CommentaryLine } from '@/match/session'
import { getPlaystyleById } from '@/utils/playerMetadata'

// Broadcast-style caption over the pitch for the action being shown. Only lines already revealed by playback
// (line.t ≤ playback time) are eligible, so it can never run ahead of the pictures.
const props = defineProps<{ lines: CommentaryLine[]; time: number; importantOnly: boolean; homeColour?: string; awayColour?: string }>()

const OVERLAY = {
    /** Real seconds a caption stays up once shown (unless replaced by a newer one). */
    holdSeconds: 4.5,
    /** Ignore lines older than this many match seconds (e.g. after a replay jumps back). */
    staleSeconds: 12
}
const ROUTINE = new Set(['pass', 'pass_completed', 'possession_change', 'dribble', 'throw_in', 'goal_kick', 'kickoff'])

const candidate = computed(() => props.lines.find((line) => line.t <= props.time + 0.05 && props.time - line.t <= OVERLAY.staleSeconds && (!props.importantOnly || !ROUTINE.has(line.type) || line.playstyles.length > 0)) ?? null)

const shown = ref<CommentaryLine | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined

watch(() => candidate.value?.id, () => {
    const line = candidate.value
    if (!line || line.id === shown.value?.id) return
    shown.value = line
    clearTimeout(timer)
    timer = setTimeout(() => (shown.value = null), OVERLAY.holdSeconds * 1000)
}, { immediate: true })

// A replay that jumps back before the shown line hides it at once.
watch(() => props.time, (time) => {
    if (shown.value && shown.value.t > time + 0.05) shown.value = null
})

onBeforeUnmount(() => clearTimeout(timer))

const teamColour = computed(() => (shown.value?.side === 'away' ? props.awayColour : shown.value?.side === 'home' ? props.homeColour : undefined))
const trait = computed(() => (shown.value?.playstyles[0] ? getPlaystyleById(shown.value.playstyles[0]) : null))
</script>

<template>
    <div class="overlay" aria-live="polite">
        <Transition name="caption">
            <p v-if="shown" :key="shown.id" class="caption" :class="{ 'is-goal': shown.type === 'goal' }" :style="{ '--team': teamColour ?? 'var(--c-accent)' }">
                <span class="caption__clock num">{{ shown.clock }}</span>
                <span v-if="trait" class="caption__trait"><PlaystyleIcon :id="trait.id" :size="18" />{{ trait.name }}</span>
                <span v-else-if="shown.type === 'goal'" class="caption__trait">Goal</span>
                <span class="caption__text">{{ shown.type === 'goal' ? shown.text.replace(/^GOAL!\s*/, '') : shown.text }}</span>
            </p>
        </Transition>
    </div>
</template>

<style scoped>
.overlay {
    position: absolute;
    right: 0;
    bottom: var(--space-4);
    left: 0;
    display: grid;
    justify-items: center;
    padding: 0 var(--space-4);
    pointer-events: none;
}

.caption {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    max-width: min(760px, 100%);
    padding: 8px 22px;
    background: linear-gradient(90deg, rgb(9 11 14 / 0.94), rgb(20 23 29 / 0.94));
    clip-path: polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%);
    box-shadow: inset 3px 0 0 var(--c-accent), inset -3px 0 0 var(--c-accent);
    font-size: 0.9375rem;
    color: var(--c-text);
}

.caption.is-goal {
    box-shadow: inset 4px 0 0 var(--team), inset -4px 0 0 var(--team);
    background: linear-gradient(90deg, color-mix(in srgb, var(--team) 40%, rgb(9 11 14 / 0.94)), rgb(9 11 14 / 0.94));
}

.caption__clock {
    flex: none;
    font-size: 0.75rem;
    font-weight: 800;
    color: var(--c-text-muted);
}

.caption__trait {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    font-weight: 900;
    color: var(--c-accent);
    letter-spacing: 0.04em;
    text-transform: uppercase;
}

.caption__text {
    min-width: 0;
    line-height: 1.35;
}

.caption-enter-active,
.caption-leave-active {
    transition: opacity 220ms, transform 220ms;
}

.caption-enter-from,
.caption-leave-to {
    opacity: 0;
    transform: translateY(8px);
}

@media (max-width: 640px) {
    .caption {
        flex-wrap: wrap;
        gap: 2px var(--space-2);
        font-size: 0.8125rem;
    }
}

@media (prefers-reduced-motion: reduce) {
    .caption-enter-active,
    .caption-leave-active {
        transition: none;
    }
}
</style>
