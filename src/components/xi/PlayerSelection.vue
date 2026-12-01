<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import PositionTabs from '@/components/squad/PositionTabs.vue'
import AvailabilityTabs from '@/components/xi/AvailabilityTabs.vue'
import PlaystyleChips from '@/components/player/PlaystyleChips.vue'
import { useSquadBuilder, type Target } from '@/composables/useSquadBuilder'
import type { GroupFilter } from '@/composables/usePlayers'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import CaptainArmband from '@/components/xi/CaptainArmband.vue'
import { describeAssessment, FIT_LABEL, FIT_TONE } from '@/utils/positionFit'
import { AVAILABILITY_TABS, availabilityCounts, CANDIDATE_SORTS, filterPool, groupCounts, type Availability, type CandidateSort } from '@/utils/squadSelection'
import type { Player } from '@/types/player'
import placeholder from '@/assets/cards/player-placeholder.webp'

const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const emit = defineEmits<{ picked: [] }>()

const builder = useSquadBuilder()
const query = ref('')
const group = ref<GroupFilter>('ALL')
const sort = ref<CandidateSort>('fit')
const availability = ref<Availability>('available')
let sortBeforeContext: CandidateSort | null = null
const REFRESH_MS = 220
const refreshing = ref(false)
let refreshTimer: ReturnType<typeof setTimeout> | undefined
const listId = `xi-pool-${useId()}`
const searchInput = ref<HTMLInputElement | null>(null)

const target = computed(() => builder.target.value)
const occupantId = computed(() => (target.value ? builder.occupant(target.value) : null))
const occupant = computed(() => (occupantId.value ? builder.roster.value.get(occupantId.value) ?? null : null))
const targetPosition = computed(() => builder.slotPosition(target.value))
const isCaptain = computed(() => !!occupant.value && builder.captainId.value === occupant.value.id)
const swapping = computed(() => builder.swapFrom.value !== null)
const inspection = computed(() => (target.value && occupantId.value ? builder.assessmentAt(target.value, occupantId.value) : null))
const pool = computed(() => builder.candidates(target.value, sort.value).filter(({ player }) => player.id !== occupantId.value))
// A pitch spot can be filled from the bench, so subs join the Available tab there. Bench spots keep Available to unassigned players only.
const subsEligible = computed(() => target.value?.kind === 'slot')
const scopedPool = (tab: Availability) => (tab === 'available' && subsEligible.value ? pool.value.filter(({ location }) => !location || location.kind === 'bench') : null)
const tabCounts = computed(() => {
    const base = availabilityCounts(pool.value)
    return subsEligible.value ? { ...base, available: base.available + base.bench } : base
})
const counts = computed(() => {
    const scoped = scopedPool(availability.value)
    return scoped ? groupCounts(scoped, 'all', query.value) : groupCounts(pool.value, availability.value, query.value)
})
const tabLabel = computed(() => AVAILABILITY_TABS.find((tab) => tab.id === availability.value)?.label ?? 'All')
const filtering = computed(() => Boolean(query.value.trim()) || group.value !== 'ALL')

const heading = computed(() => (target.value ? 'Select player' : 'Players'))
const context = computed(() => {
    if (!target.value) return null
    return target.value.kind === 'bench' ? `Bench ${target.value.index + 1}` : targetPosition.value
})

const rows = computed(() => {
    const scoped = scopedPool(availability.value)
    return filterPool(scoped ?? pool.value, { availability: scoped ? 'all' : availability.value, group: group.value, query: query.value })
})

const emptyMessage = computed(() => {
    if (filtering.value) return `No players in ${tabLabel.value} match your search or position filter.`
    if (availability.value === 'available') return tabCounts.value.all ? 'Every player is already in your squad. Use the Starting XI or Bench tab to replace or swap someone.' : 'No players to pick yet.'
    if (availability.value === 'starting') return 'No one is on the pitch yet.'
    if (availability.value === 'bench') return 'Your bench is empty.'
    return 'No players to pick yet.'
})

const clearFilters = () => {
    query.value = ''
    group.value = 'ALL'
}

watch(target, (next, previous) => {
    if (swapping.value) return
    if (next && !previous) {
        sortBeforeContext = sort.value
        if (next.kind === 'slot') sort.value = 'effective'
    }
    if (!next && previous && sortBeforeContext) {
        sort.value = sortBeforeContext
        sortBeforeContext = null
    }
    if (next) availability.value = tabCounts.value.available ? 'available' : 'all'
    else availability.value = 'available'
}, { immediate: true })

const describeLocation = (location: Target | null) => {
    if (!location) return null
    return location.kind === 'bench' ? `Bench ${location.index + 1}` : builder.slotPosition(location)
}

const rowLabel = (player: Player, location: Target | null) => {
    const where = describeLocation(location)
    const verb = target.value ? `Put in ${context.value}` : location ? 'Show' : 'Add'
    return `${verb}: ${player.name}, ${player.position}, ${player.overall} overall${where ? `, currently ${where}` : ''}`
}

const thumb = (player: Player) => player.avatarUrl ?? placeholder

const pick = (player: Player, location: Target | null) => {
    const where = target.value
    if (where) {
        builder.placeAt(where, player.id)
        builder.select(null)
        emit('picked')
        return
    }
    if (location) return builder.select(location)
    builder.quickPlace(player.id)
    emit('picked')
}

const removeOccupant = () => {
    if (!target.value) return
    builder.remove(target.value)
    builder.select(null)
    emit('picked')
}

const toggleCaptain = () => {
    if (occupant.value) builder.toggleCaptain(occupant.value.id)
}

const focusSearch = () => searchInput.value?.focus({ preventScroll: true })

defineExpose({ focusSearch })

const cancel = () => {
    builder.swapFrom.value = null
    builder.select(null)
}

const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && (target.value || swapping.value)) cancel()
}

watch([availability, group, sort], () => {
    refreshing.value = true
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => (refreshing.value = false), REFRESH_MS)
})

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    clearTimeout(refreshTimer)
})
</script>

<template>
    <div class="pool">
        <header v-if="!embedded || occupant || swapping" class="pool__head">
            <div v-if="!embedded" class="pool__title-row">
                <h3 class="pool__title">{{ swapping ? 'Choose a spot' : heading }}</h3>
                <span v-if="context && !swapping" class="pool__context">{{ context }}</span>
                <button v-if="target || swapping" class="pool__close" type="button" aria-label="Clear selection" @click="cancel">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
            </div>

            <div v-if="occupant && !swapping" class="pool__inspect">
                <div class="pool__inspect-card" aria-hidden="true">
                    <PlayerCard :player="occupant" variant="mini" :holo="false" :captain="isCaptain" :label="occupant.nickname ?? occupant.name.split(' ')[0]" :overall="inspection?.effective" />
                </div>
                <div class="pool__inspect-info">
                    <p class="pool__inspect-name">{{ occupant.name }}</p>
                    <p class="pool__inspect-role">
                        <span class="pool__inspect-pos">{{ inspection?.position ?? occupant.position }}</span>
                        <span v-if="inspection" class="pool__fit" :class="`is-${FIT_TONE[inspection.fit]}`" :title="describeAssessment(inspection)">
                            <span class="pool__fit-dot" aria-hidden="true" />{{ FIT_LABEL[inspection.fit] }}<span class="pool__fit-pct num">{{ Math.round(inspection.multiplier * 100) }}%</span>
                        </span>
                    </p>
                </div>
                <p class="pool__inspect-rating" :aria-label="inspection && inspection.delta ? `Effective overall ${inspection.effective}, base ${occupant.overall}` : `Overall ${occupant.overall}`">
                    <span class="pool__inspect-ovr num" :class="inspection && inspection.delta < 0 ? `is-${FIT_TONE[inspection.fit]}` : ''">{{ inspection?.effective ?? occupant.overall }}</span>
                    <s v-if="inspection && inspection.delta" class="pool__inspect-base num">{{ occupant.overall }}</s>
                    <span class="pool__inspect-unit">OVR</span>
                </p>
                <div class="pool__actions">
                    <button v-if="target?.kind === 'slot'" class="pool__action pool__action--captain" :class="{ 'is-on': isCaptain }" type="button" :aria-pressed="isCaptain" :title="isCaptain ? 'Remove captaincy' : 'Make captain'" @click="toggleCaptain">
                        <CaptainArmband class="pool__armband" :active="isCaptain" />{{ isCaptain ? 'Captain' : 'Make captain' }}
                    </button>
                    <button class="pool__action pool__action--danger" type="button" title="Remove from squad" @click="removeOccupant">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>Remove
                    </button>
                </div>
            </div>
        </header>

        <template v-if="!swapping">
            <div class="pool__controls">
                <AvailabilityTabs v-model="availability" :counts="tabCounts" :controls="listId" />
                <div class="pool__search-row">
                    <label class="pool__search">
                        <span class="sr-only">Search players</span>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="11" cy="11" r="6.5" />
                            <path d="M16 16l4.5 4.5" />
                        </svg>
                        <input ref="searchInput" v-model="query" type="search" placeholder="Search" autocomplete="off" spellcheck="false" />
                    </label>
                    <label class="pool__sort">
                        <span class="sr-only">Sort players</span>
                        <select v-model="sort">
                            <option v-for="option in CANDIDATE_SORTS" :key="option.id" :value="option.id">{{ option.label }}</option>
                        </select>
                    </label>
                </div>

                <PositionTabs v-model="group" class="pool__tabs" :counts="counts" :controls="listId" />
            </div>

            <ul v-if="refreshing" class="pool__list" role="status" aria-label="Updating players">
                <li v-for="index in Math.min(Math.max(rows.length, 3), 8)" :key="index" class="pool__skeleton">
                    <span class="shimmer pool__sk-thumb" />
                    <span class="pool__sk-lines"><span class="shimmer pool__sk-line" /><span class="shimmer pool__sk-line pool__sk-line--short" /></span>
                    <span class="shimmer pool__sk-ovr" />
                </li>
            </ul>
            <ul v-show="!refreshing" :id="listId" class="pool__list" role="tabpanel" aria-label="Players">
                <li v-for="{ player, assessment, location } in rows" :key="player.id" class="pool__item" :class="{ 'is-assigned': location, 'is-current': player.id === occupantId }">
                    <button
                        class="pool__row"
                        type="button"
                        :disabled="player.id === occupantId"
                        :data-drag-player="props.embedded ? undefined : player.id"
                        :aria-label="rowLabel(player, location)"
                        @click="pick(player, location)"
                    >
                        <img class="pool__thumb" :src="thumb(player)" alt="" width="40" height="40" loading="lazy" decoding="async" draggable="false" />
                        <span class="pool__who">
                            <span class="pool__name">{{ player.name }}</span>
                            <span class="pool__meta">
                                {{ player.position }}<template v-if="player.profile.secondaryPositions.length">, {{ player.profile.secondaryPositions.join(', ') }}</template>
                                <template v-if="assessment"> · <span :class="`is-${FIT_TONE[assessment.fit]}`">{{ FIT_LABEL[assessment.fit] }}</span></template>
                            </span>
                        </span>
                        <span class="pool__rating">
                            <span class="pool__ovr num" :class="assessment && assessment.delta < 0 ? `is-${FIT_TONE[assessment.fit]}` : ''">{{ assessment?.effective ?? player.overall }}</span>
                            <span v-if="assessment && assessment.delta" class="pool__base num">{{ player.overall }}</span>
                        </span>
                        <span class="pool__status" aria-hidden="true">
                            <template v-if="location">
                                <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                                <span>{{ describeLocation(location) }}</span>
                            </template>
                            <svg v-else viewBox="0 0 24 24"><path d="M12 6v12M6 12h12" /></svg>
                        </span>
                    </button>
                    <PlaystyleChips v-if="player.traits.length" class="pool__traits" :traits="player.traits" :size="22" :limit="3" />
                </li>
                <li v-if="!rows.length" class="pool__empty">
                    <p>{{ emptyMessage }}</p>
                    <button v-if="filtering" class="pool__link" type="button" @click="clearFilters">Clear filters</button>
                    <span v-else-if="availability === 'available' && tabCounts.all" class="pool__links">
                        <button class="pool__link" type="button" @click="availability = 'starting'">Starting XI</button>
                        <button class="pool__link" type="button" @click="availability = 'bench'">Bench</button>
                    </span>
                </li>
            </ul>
        </template>
    </div>
</template>

<style scoped>
.pool {
    display: flex;
    flex-direction: column;
    min-height: 0;
}

.pool__head {
    display: grid;
    gap: var(--space-3);
    padding-bottom: var(--space-3);
}

.pool__title-row {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    min-height: 32px;
}

.pool__title {
    font-size: 1.125rem;
    font-weight: 700;
}

.pool__context {
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--c-accent);
}

.pool__close {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    margin-left: auto;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.pool__close:hover {
    background: rgb(248 250 252 / 0.06);
    color: var(--c-text);
}

.pool__close svg {
    width: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
}

.pool__inspect {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) auto;
    grid-template-areas:
        'card info rating'
        'card actions actions';
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3) var(--space-2) var(--space-2);
    border-radius: 6px;
    background: rgb(248 250 252 / 0.03);
}

.pool__inspect-card {
    grid-area: card;
    align-self: start;
}

.pool__inspect-card :deep(.card) {
    --w: 56px;
}

.pool__inspect-info {
    grid-area: info;
    display: grid;
    gap: 2px;
    min-width: 0;
}

.pool__inspect-name {
    overflow: hidden;
    font-weight: 700;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.pool__inspect-role {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px var(--space-2);
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.pool__inspect-pos {
    font-weight: 700;
    color: var(--c-text);
}

.pool__fit {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 600;
}

.pool__fit-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
}

.pool__fit-pct {
    color: var(--c-text-muted);
}

.pool__inspect-rating {
    grid-area: rating;
    display: flex;
    align-items: baseline;
    gap: 6px;
    line-height: 1;
}

.pool__inspect-ovr {
    font-size: 1.75rem;
    font-stretch: 62%;
    font-weight: 900;
}

.pool__inspect-base {
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--c-text-faint);
}

.pool__inspect-unit {
    font-size: var(--fs-label);
    font-weight: 650;
    color: var(--c-text-muted);
}

.pool__actions {
    grid-area: actions;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-left: -6px;
}

.pool__action {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    padding: 0 8px 0 6px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 650;
    cursor: pointer;
    transition: background var(--dur-fast), color var(--dur-fast), border-color var(--dur-fast);
}

.pool__action svg {
    width: 14px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.pool__armband {
    width: 20px;
    flex: none;
}

.pool__action:hover {
    background: rgb(248 250 252 / 0.06);
    color: var(--c-text);
}

.pool__action:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: -2px;
}

.pool__action.is-on {
    border-color: rgb(245 163 11 / 0.35);
    background: var(--c-accent-soft);
    color: var(--c-accent);
}

.pool__action--danger {
    margin-left: auto;
    color: rgb(248 113 113 / 0.75);
}

.pool__action--danger:hover {
    background: rgb(248 113 113 / 0.1);
    color: var(--c-danger);
}

.pool__controls {
    position: sticky;
    top: 0;
    z-index: 2;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    padding-bottom: var(--space-2);
    background: inherit;
}

.pool__search {
    display: flex;
    align-items: center;
    padding-inline: var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: var(--c-canvas);
}

.pool__search:focus-within {
    border-color: var(--c-text-muted);
}

.pool__search svg {
    width: 16px;
    flex: none;
    fill: none;
    stroke: var(--c-text-muted);
    stroke-width: 1.8;
    stroke-linecap: round;
}

.pool__search input {
    width: 100%;
    min-height: 38px;
    padding: 0 0 0 var(--space-2);
    border: 0;
    background: transparent;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
}

.pool__search input:focus {
    outline: none;
}

.pool__search-row {
    display: flex;
    gap: var(--space-2);
}

.pool__search {
    flex: 1;
    min-width: 0;
}

.pool__sort {
    flex: none;
}

.pool__tabs :deep(.tabs__list) {
    gap: var(--space-4);
}

.pool__sort select {
    height: 100%;
    min-height: 40px;
    padding: 0 22px 0 10px;
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background:
        linear-gradient(45deg, transparent 50%, var(--c-text-muted) 50%) right 11px center / 5px 5px no-repeat,
        linear-gradient(-45deg, transparent 50%, var(--c-text-muted) 50%) right 6px center / 5px 5px no-repeat,
        transparent;
    color: var(--c-text-muted);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 650;
    appearance: none;
    cursor: pointer;
}

.pool__sort select:hover,
.pool__sort select:focus-visible {
    outline: none;
    color: var(--c-text);
}

.pool__list {
    display: grid;
    align-content: start;
    flex: 1;
    min-height: 0;
    margin: 0 calc(var(--space-2) * -1);
    padding: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    list-style: none;
    scrollbar-width: thin;
    scrollbar-color: var(--c-line-strong) transparent;
}

.pool__item {
    position: relative;
    border-radius: 6px;
    transition: background var(--dur-fast);
}

.pool__item:hover {
    background: rgb(248 250 252 / 0.04);
}

.pool__item.is-current {
    background: rgb(245 163 11 / 0.06);
}

.pool__row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto minmax(44px, auto);
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 56px;
    padding: var(--space-2);
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-touch-callout: none;
    user-select: none;
}

.pool__row:not(:disabled):active {
    cursor: grabbing;
}

.pool__row:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: -2px;
    border-radius: 6px;
}

.pool__row:disabled {
    cursor: default;
}

.pool__thumb {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    object-fit: cover;
    object-position: 50% 0;
    background: var(--c-surface-raised);
    pointer-events: none;
}

.pool__who {
    display: grid;
    gap: 2px;
    min-width: 0;
}

.pool__name {
    overflow: hidden;
    font-size: var(--fs-body);
    font-weight: 650;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.pool__meta {
    overflow: hidden;
    font-size: 0.75rem;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--c-text-muted);
}

.is-good { color: var(--fit-good); }
.is-close { color: var(--fit-close); }
.is-okay { color: var(--fit-okay); }
.is-poor { color: var(--fit-poor); }
.is-bad { color: var(--fit-bad); }

.pool__rating {
    display: grid;
    justify-items: end;
}

.pool__ovr {
    font-size: 1.375rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
}

.pool__base {
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-text-faint);
    text-decoration: line-through;
}

.pool__status {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 3px;
    font-size: 0.6875rem;
    font-weight: 700;
    white-space: nowrap;
    color: var(--c-text-faint);
}

.pool__status svg {
    width: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.pool__item.is-assigned .pool__status {
    color: var(--fit-good);
}

.pool__item:hover:not(.is-assigned) .pool__status {
    color: var(--c-text);
}

.pool__traits {
    margin: -10px 0 0 calc(40px + var(--space-3) + var(--space-2) - 5px);
    padding-bottom: var(--space-1);
}

.pool__skeleton {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) 32px;
    align-items: center;
    gap: var(--space-3);
    min-height: 56px;
    padding: var(--space-2);
}

.pool__sk-thumb,
.pool__sk-line,
.pool__sk-ovr {
    display: block;
    background: var(--c-surface-raised);
}

.pool__sk-thumb {
    width: 40px;
    height: 40px;
    border-radius: 50%;
}

.pool__sk-lines {
    display: grid;
    gap: 6px;
}

.pool__sk-line {
    width: 60%;
    height: 12px;
    border-radius: 3px;
}

.pool__sk-line--short {
    width: 35%;
    height: 10px;
}

.pool__sk-ovr {
    width: 28px;
    height: 22px;
    border-radius: 3px;
}

.pool__empty {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    padding: var(--space-5) var(--space-4);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
    text-align: center;
}

.pool__links {
    display: flex;
    gap: var(--space-4);
}

.pool__link {
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--c-accent);
    font: inherit;
    font-weight: 650;
    cursor: pointer;
}

.pool__link:hover {
    text-decoration: underline;
}

@media (max-width: 420px) {
    .pool__tabs :deep(.tabs__list) {
        gap: var(--space-3);
    }

    .pool__row {
        gap: var(--space-2);
    }
}

@media (prefers-reduced-motion: reduce) {
    .pool__item {
        transition: none;
    }
}
</style>
