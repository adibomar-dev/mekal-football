<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'
import TacticalPitch from '@/components/xi/TacticalPitch.vue'
import SquadSummary from '@/components/xi/SquadSummary.vue'
import SquadAnalysis from '@/components/xi/SquadAnalysis.vue'
import PlayerSelection from '@/components/xi/PlayerSelection.vue'
import PlayerSelectionSheet from '@/components/xi/PlayerSelectionSheet.vue'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import SubstituteBench from '@/components/xi/SubstituteBench.vue'
import LineupExport from '@/components/xi/LineupExport.vue'
import MatchComingSoon from '@/components/xi/MatchComingSoon.vue'
import { useLineupExport } from '@/composables/useLineupExport'
import { provideSquadBuilder } from '@/composables/useSquadBuilder'
import { provideSquadDrag } from '@/composables/useSquadDrag'
import { MATCH_SIMULATOR_ENABLED } from '@/config/features'
import type { Player } from '@/types/player'

// The simulator stays in the codebase but is only bundled and reachable when the release flag is on.
const MatchCentre = MATCH_SIMULATOR_ENABLED ? defineAsyncComponent(() => import('@/components/match/MatchCentre.vue')) : null
const matchEnabled = MatchCentre !== null

const props = defineProps<{ players: Player[] }>()

const TOAST_MS = 5000

const builder = provideSquadBuilder(toRef(props, 'players'))
const drag = provideSquadDrag(builder)
const compact = ref(false)
const sidebar = ref<InstanceType<typeof PlayerSelection> | null>(null)
const toast = ref<string | null>(null)
let media: MediaQueryList | undefined
let toastTimer: ReturnType<typeof setTimeout> | undefined
const poster = ref<InstanceType<typeof LineupExport> | null>(null)
const exporting = ref(false)
const lineupExport = useLineupExport(poster, exporting)

const matchOpen = ref(false)
const comingSoonOpen = ref(false)

const shareLabel = computed(() => (lineupExport.state.value === 'working' ? 'Creating image...' : 'Share your XI'))

const selectedSlot = computed(() => (builder.target.value?.kind === 'slot' ? builder.target.value.id : null))
const swapSlot = computed(() => (builder.swapFrom.value?.kind === 'slot' ? builder.swapFrom.value.id : null))
const swapName = computed(() => (builder.swapFrom.value ? builder.roster.value.get(builder.occupant(builder.swapFrom.value) ?? '')?.name ?? 'this spot' : null))
const sheetOpen = computed(() => compact.value && builder.target.value !== null && builder.swapFrom.value === null)
const sheetContext = computed(() => {
    const where = builder.target.value
    if (!where) return undefined
    return where.kind === 'bench' ? `Bench ${where.index + 1}` : builder.slotPosition(where) ?? undefined
})
const ghostStyle = computed(() => (drag.state.value ? { transform: `translate3d(${drag.state.value.x}px, ${drag.state.value.y}px, 0)` } : undefined))
const poolDrop = computed(() => Boolean(drag.state.value?.source) && drag.state.value?.over === 'pool')

const onSelectSlot = (id: string) => builder.select({ kind: 'slot', id })

const pickForMe = () => builder.autoPick()

const resetLineup = () => {
    if (!builder.filled.value && !builder.benchPlayers.value.some(Boolean)) return
    if (window.confirm('Reset your XI? This clears the pitch, bench and captain.')) builder.reset()
}

const openMatch = () => {
    if (matchEnabled) matchOpen.value = true
    else comingSoonOpen.value = true
}

const undo = () => builder.undo()

const closeSheet = () => builder.select(null)

const cancelSwap = () => {
    builder.swapFrom.value = null
    builder.select(null)
}

const syncCompact = () => {
    compact.value = Boolean(media?.matches)
}

watch(() => builder.target.value, (next) => {
    if (next && !compact.value && !builder.swapFrom.value && !builder.occupant(next)) nextTick(() => sidebar.value?.focusSearch())
})

watch(() => builder.change.value, (next) => {
    if (!next) return
    toast.value = next.message
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = null), TOAST_MS)
})

onMounted(() => {
    media = window.matchMedia('(max-width: 960px)')
    syncCompact()
    media.addEventListener('change', syncCompact)
})

onBeforeUnmount(() => {
    media?.removeEventListener('change', syncCompact)
    clearTimeout(toastTimer)
})
</script>

<template>
    <section class="xi" aria-labelledby="xi-title">
        <header class="xi__intro">
            <p class="xi__eyebrow">Mekal XI</p>
            <h2 id="xi-title" class="h1 xi__headline">You're the <span class="accent">manager.</span></h2>
            <p class="xi__dek">Your formation. Your players.</p>
        </header>

        <div class="xi__workspace" @pointerdown="drag.onPointerDown">
            <SquadSummary class="xi__toolbar" />

            <div class="xi__board">
                <div class="xi__squad">
                    <p v-if="swapName" class="xi__swap" role="status">
                        Moving <strong>{{ swapName }}</strong>. Choose a spot.
                        <button type="button" @click="cancelSwap">Cancel</button>
                    </p>

                    <TacticalPitch
                        class="xi__pitch"
                        :entries="builder.lineup.value"
                        :captain-id="builder.captainId.value"
                        :selected-slot="selectedSlot"
                        :swap-slot="swapSlot"
                        @select="onSelectSlot"
                    />

                    <SubstituteBench />
                </div>

                <aside v-if="!compact" class="xi__side" aria-label="Players">
                    <div class="xi__panel" :class="{ 'is-pool-drop': poolDrop }" data-drop="pool">
                        <PlayerSelection ref="sidebar" />
                    </div>
                </aside>
            </div>

            <SquadAnalysis />

            <div class="xi__actions">
                <button class="btn btn--secondary xi__auto" type="button" title="Fill the squad by position fit, then rating" @click="pickForMe">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" /></svg>
                    Auto pick
                </button>
                <button class="xi__reset" type="button" title="Reset squad" aria-label="Reset squad" @click="resetLineup">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" /></svg>
                </button>
                <p class="xi__notice" :class="{ 'is-error': lineupExport.state.value === 'error' }" aria-live="polite">{{ lineupExport.message.value ?? builder.notice.value }}</p>
                <button v-if="matchEnabled" class="btn btn--secondary xi__simulate" type="button" :title="matchEnabled ? 'Play a simulated match against a fictional opponent' : 'Match simulator coming soon'" @click="openMatch">Play match</button>
                <button class="btn btn--primary xi__share" type="button" :disabled="lineupExport.state.value === 'working' || !builder.filled.value" :aria-busy="lineupExport.state.value === 'working'" @click="lineupExport.share">{{ shareLabel }}</button>
            </div>

            <p class="xi__disclaimer">
                <template v-if="builder.suggested.value">Suggested XI: picked by position fit, then rating. </template>
            </p>
        </div>

        <PlayerSelectionSheet :open="sheetOpen" :context="sheetContext" @close="closeSheet">
            <PlayerSelection embedded @picked="closeSheet" />
        </PlayerSelectionSheet>

        <Teleport to="body">
            <div v-if="drag.draggingPlayer.value" class="xi-ghost" :style="ghostStyle" aria-hidden="true">
                <PlayerCard :player="drag.draggingPlayer.value" variant="mini" :holo="false" />
            </div>
            <Transition name="xi-toast">
                <div v-if="toast" class="xi-toast" role="status" aria-live="polite">
                    <span>{{ toast }}</span>
                    <button v-if="builder.canUndo.value" type="button" @click="undo">Undo</button>
                </div>
            </Transition>
        </Teleport>

        <LineupExport v-if="exporting" ref="poster" />

        <Teleport to="body">
            <MatchCentre v-if="MatchCentre && matchOpen" @close="matchOpen = false" />
            <MatchComingSoon v-if="comingSoonOpen" @close="comingSoonOpen = false" />
        </Teleport>
    </section>
</template>

<style scoped>
.xi {
    --pitch-w: clamp(440px, calc((100svh - 180px) * 0.8), 720px);

    display: grid;
    gap: var(--space-6);
}

.xi__intro {
    display: grid;
    gap: var(--space-2);
}

.xi__eyebrow {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--c-accent);
}

.xi__eyebrow::before {
    content: '';
    width: 32px;
    height: 1px;
    background: currentColor;
}

.xi__headline {
    line-height: 0.92;
}

.xi__dek {
    font-size: var(--fs-lead);
    color: var(--c-text-muted);
}

.xi__workspace {
    display: grid;
    gap: var(--space-4);
}

.xi__board {
    display: grid;
    grid-template-columns: minmax(0, 45fr) minmax(340px, 55fr);
    gap: 28px;
}

.xi__squad {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    min-width: 0;
}

.xi__pitch {
    width: min(100%, var(--pitch-w));
    justify-self: center;
}

.xi__side {
    position: relative;
    min-width: 0;
}

.xi__panel {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    padding: var(--space-3) var(--space-3) 0;
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: var(--c-surface-sunken);
    transition: border-color var(--dur-fast), background var(--dur-fast);
}

.xi__panel > :deep(.pool) {
    flex: 1;
    min-height: 0;
}

.xi__panel :deep(.pool__controls) {
    background: var(--c-surface-sunken);
}

.xi__swap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.xi__swap strong {
    color: var(--c-text);
}

.xi__swap button {
    margin-left: auto;
    min-height: 32px;
    padding: 4px 0;
    border: 0;
    background: none;
    font-weight: 650;
    color: var(--c-accent);
    cursor: pointer;
}

.xi__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--c-line);
}

.xi__auto svg {
    width: 16px;
    flex: none;
    fill: currentColor;
    color: var(--c-accent);
}

.xi__reset {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 1px solid var(--c-line);
    border-radius: var(--radius-md);
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
    transition: border-color var(--dur-fast), color var(--dur-fast), background var(--dur-fast);
}

.xi__reset:hover {
    border-color: var(--c-line-strong);
    background: rgb(248 250 252 / 0.06);
    color: var(--c-text);
}

.xi__reset:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.xi__reset svg {
    width: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.xi__notice {
    flex: 1;
    min-width: 12ch;
    font-size: var(--fs-small);
    color: var(--c-accent);
}

.xi__notice.is-error {
    color: #e07a6f;
}

.xi__panel.is-pool-drop {
    border-color: var(--c-text-muted);
    background: var(--c-surface);
}

.xi-ghost {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 90;
    width: 64px;
    margin: -48px 0 0 -32px;
    pointer-events: none;
    filter: drop-shadow(0 10px 18px rgb(0 0 0 / 0.5));
}

.xi-ghost :deep(.card) {
    --w: 64px;
}

.xi-toast {
    position: fixed;
    left: 50%;
    bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
    z-index: 85;
    display: flex;
    align-items: center;
    gap: var(--space-4);
    max-width: calc(100vw - 32px);
    padding: 10px 12px 10px 16px;
    border: 1px solid var(--c-line-strong);
    border-radius: 6px;
    background: var(--c-surface-raised);
    font-size: var(--fs-small);
    translate: -50% 0;
}

:global(html.is-dragging-player .xi-toast),
:global(html.is-dragging-player .xi-toast button) {
    pointer-events: none;
}

:global(html.is-dragging-player .xi-toast) {
    opacity: 0.35;
}

.xi-toast button {
    flex: none;
    min-height: 32px;
    padding: 0 8px;
    border: 0;
    background: none;
    font: inherit;
    font-weight: 700;
    color: var(--c-accent);
    cursor: pointer;
}

.xi-toast-enter-active,
.xi-toast-leave-active {
    transition: opacity 160ms var(--ease-out), transform 200ms var(--ease-out);
}

.xi-toast-enter-from,
.xi-toast-leave-to {
    opacity: 0;
    transform: translateY(8px);
}

@media (prefers-reduced-motion: reduce) {
    .xi__panel,
    .xi-toast-enter-active,
    .xi-toast-leave-active {
        transition: none;
    }
}

:global(html.is-dragging-player),
:global(html.is-dragging-player *) {
    cursor: grabbing !important;
    user-select: none;
}

.xi__disclaimer {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

@media (max-width: 960px) {
    .xi__board {
        grid-template-columns: minmax(0, 1fr);
    }

    .xi__pitch {
        width: min(100%, calc((100svh - 300px) * 0.8));
        justify-self: center;
    }
}

@media (max-width: 760px) {
    .xi__pitch {
        width: 100%;
    }
}

@media (max-width: 560px) {
    .xi__actions {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .xi__notice {
        grid-column: 1 / -1;
        order: 3;
        min-height: 0;
    }

    .xi__share {
        grid-column: 1 / -1;
        order: 2;
    }

    .xi__simulate {
        grid-column: 1 / -1;
        order: 1;
    }
}
</style>
