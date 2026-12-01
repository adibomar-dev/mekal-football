<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Lock, Plus } from 'lucide-vue-next'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import { PLAYSTYLE_CATEGORIES, PLAYSTYLE_CATEGORY_LABELS, type PlaystyleCategory } from '@/constants/playstyles'
import { RECOMMENDED_PLAYSTYLES } from '@/config/playstyleRecommendations'
import type { Registration } from '@/composables/useRegistration'
import type { Attribute } from '@/types/player'
import { eligiblePlaystyles, getPlaystyle, playstyleCost } from '@/utils/playerBuild'
import { statLabels } from '@/utils/playerRating'

type Filter = 'all' | 'recommended' | 'available' | 'equipped'
type RowState = 'equipped' | 'locked' | 'short' | 'full' | 'available'

const FILTERS: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'recommended', label: 'For you' },
    { id: 'available', label: 'Ready' },
    { id: 'equipped', label: 'Equipped' }
]

const props = defineProps<{ registration: Registration }>()

const reg = props.registration
// Start on everything so every playstyle (and why some are locked) is visible without changing filters.
const filter = ref<Filter>('all')
const category = ref<PlaystyleCategory | 'any'>('any')

const position = computed(() => reg.draft.position ?? 'ST')
const labels = computed(() => statLabels(position.value))
const recommended = computed(() => new Set(RECOMMENDED_PLAYSTYLES[position.value]))
const eligible = computed(() => (reg.playerType.value ? eligiblePlaystyles(reg.playerType.value) : []))
const categories = computed(() => PLAYSTYLE_CATEGORIES.filter((id) => eligible.value.some((playstyle) => playstyle.category === id)))
const equipped = computed(() => reg.draft.playstyles.map((id) => getPlaystyle(id)).filter((playstyle) => playstyle != null))
const emptySlots = computed(() => Math.max(0, reg.config.maximumPlaystyles - equipped.value.length))

const rows = computed(() =>
    eligible.value
        .map((playstyle) => {
            const block = reg.blockFor(playstyle.id)
            const cost = playstyleCost(playstyle.id, reg.config)
            const requirements = (Object.entries(playstyle.requires) as [Attribute, number][]).map(([key, value]) => ({ key, label: labels.value[key], value, current: reg.draft.attributes[key], met: reg.draft.attributes[key] >= value }))
            const state: RowState = block === 'owned' ? 'equipped' : block === 'requirement' ? 'locked' : block === 'points' ? 'short' : block === 'limit' ? 'full' : 'available'
            return { playstyle, cost, requirements, state, recommended: recommended.value.has(playstyle.id) }
        })
        .filter((row) => {
            if (category.value !== 'any' && row.playstyle.category !== category.value) return false
            if (filter.value === 'recommended') return row.recommended
            if (filter.value === 'available') return row.state === 'available'
            if (filter.value === 'equipped') return row.state === 'equipped'
            return true
        })
        .sort((a, b) => Number(b.state === 'equipped') - Number(a.state === 'equipped') || Number(b.state === 'available') - Number(a.state === 'available'))
)

type Row = (typeof rows.value)[number]

const counts = computed(() => ({
    all: eligible.value.length,
    recommended: eligible.value.filter((playstyle) => recommended.value.has(playstyle.id)).length,
    available: eligible.value.filter((playstyle) => reg.blockFor(playstyle.id) === null).length,
    equipped: reg.draft.playstyles.length
}))

/** Why a playstyle cannot be equipped right now, from the shared build rules. */
const reasonFor = (row: Row) => {
    if (row.state === 'locked') return row.requirements.filter((req) => !req.met).map((req) => `Requires ${req.label} ${req.value} · Current ${req.current}`).join(' · ')
    if (row.state === 'short') return `${row.cost} PP needed · ${reg.spend.value.remaining} PP left`
    if (row.state === 'full') return `All ${reg.config.maximumPlaystyles} slots filled`
    return ''
}

const toggle = (row: Row) => {
    if (row.state === 'available' || row.state === 'equipped') reg.togglePlaystyle(row.playstyle.id)
}
</script>

<template>
    <section class="shop" aria-labelledby="shop-title">
        <h2 id="shop-title" class="sr-only">Playstyles</h2>

        <ul class="shop__slots" aria-label="Equipped playstyles">
            <li v-for="playstyle in equipped" :key="playstyle.id">
                <button type="button" class="shop__slot" :title="`${playstyle.name} · tap to remove`" :aria-label="`Remove ${playstyle.name}, refund ${playstyleCost(playstyle.id, reg.config)} PP`" @click="reg.togglePlaystyle(playstyle.id)">
                    <PlaystyleIcon :id="playstyle.id" :size="40" :tooltip="false" />
                </button>
            </li>
            <li v-for="slot in emptySlots" :key="`empty-${slot}`" class="shop__slot is-empty" aria-hidden="true" />
        </ul>

        <div class="shop__filters">
            <div class="shop__tabs" role="group" aria-label="Show">
                <button v-for="item in FILTERS" :key="item.id" type="button" :aria-pressed="filter === item.id" @click="filter = item.id">
                    {{ item.label }} <span class="num">{{ counts[item.id] }}</span>
                </button>
            </div>
            <div v-if="categories.length > 1" class="shop__cats" role="group" aria-label="Category">
                <button type="button" :aria-pressed="category === 'any'" @click="category = 'any'">Everything</button>
                <button v-for="id in categories" :key="id" type="button" :aria-pressed="category === id" @click="category = id">{{ PLAYSTYLE_CATEGORY_LABELS[id] }}</button>
            </div>
        </div>

        <ul class="shop__list">
            <li v-for="row in rows" :key="row.playstyle.id" class="shop__row" :class="`is-${row.state}`">
                <PlaystyleIcon class="shop__icon" :id="row.playstyle.id" :size="44" :tooltip="false" />
                <div class="shop__body">
                    <p class="shop__name">
                        {{ row.playstyle.name }}
                        <span v-if="row.recommended && filter !== 'recommended'" class="shop__tag">For you</span>
                    </p>
                    <p class="shop__text">{{ row.playstyle.description }}</p>
                    <p v-if="reasonFor(row)" class="shop__reason" :class="`is-${row.state}`">{{ reasonFor(row) }}</p>
                    <p v-else-if="row.requirements.length" class="shop__reqs">
                        <span v-for="req in row.requirements" :key="req.key">{{ req.label }} {{ req.value }}</span>
                    </p>
                </div>
                <span class="shop__price num">{{ row.cost }}<small>PP</small></span>
                <button
                    class="shop__toggle"
                    type="button"
                    :disabled="row.state !== 'available' && row.state !== 'equipped'"
                    :aria-pressed="row.state === 'equipped'"
                    :aria-label="`${row.state === 'equipped' ? 'Remove' : 'Add'} ${row.playstyle.name}, ${row.cost} PP${reasonFor(row) ? `. ${reasonFor(row)}` : ''}`"
                    @click="toggle(row)"
                >
                    <Check v-if="row.state === 'equipped'" :size="18" :stroke-width="3" aria-hidden="true" />
                    <Lock v-else-if="row.state === 'locked'" :size="16" aria-hidden="true" />
                    <Plus v-else :size="18" :stroke-width="2.5" aria-hidden="true" />
                </button>
            </li>
            <li v-if="!rows.length" class="shop__empty">{{ filter === 'equipped' ? 'Nothing equipped yet.' : 'Nothing here yet.' }}</li>
        </ul>
    </section>
</template>

<style scoped>
.shop {
    display: grid;
    gap: var(--space-4);
}

.shop__slots {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 52px));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
}

.shop__slot {
    display: grid;
    place-items: center;
    width: 100%;
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--c-surface-raised);
    cursor: pointer;
}

.shop__slot:hover {
    background: var(--c-surface);
}

.shop__slot.is-empty {
    background: var(--c-surface-sunken);
    cursor: default;
}

.shop__filters {
    display: grid;
    gap: var(--space-2);
}

.shop__tabs,
.shop__cats {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: none;
}

.shop__tabs button,
.shop__cats button {
    flex: none;
    min-height: 34px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--radius-pill);
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 650;
    cursor: pointer;
}

.shop__tabs button:hover,
.shop__cats button:hover {
    color: var(--c-text);
}

.shop__tabs button[aria-pressed='true'] {
    background: var(--c-text);
    color: var(--c-canvas);
}

.shop__tabs .num {
    margin-left: 2px;
    font-size: 0.75rem;
    opacity: 0.7;
}

.shop__cats button {
    min-height: 30px;
    font-size: 0.75rem;
}

.shop__cats button[aria-pressed='true'] {
    background: var(--c-surface-raised);
    color: var(--c-text);
}

.shop__list {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
}

.shop__row {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) auto 40px;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-2);
    border-radius: var(--radius-sm);
}

.shop__row + .shop__row {
    box-shadow: 0 -1px 0 var(--c-line);
}

.shop__row.is-equipped {
    background: var(--c-accent-soft);
    box-shadow: none;
}

.shop__row.is-equipped + .shop__row {
    box-shadow: none;
}

.shop__row.is-locked .shop__icon,
.shop__row.is-short .shop__icon,
.shop__row.is-full .shop__icon {
    opacity: 0.5;
    filter: grayscale(0.7);
}

.shop__body {
    display: grid;
    gap: 2px;
    min-width: 0;
}

.shop__name {
    font-size: 0.9375rem;
    font-weight: 700;
}

.shop__tag {
    margin-left: 6px;
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-accent);
}

.shop__text {
    font-size: 0.8125rem;
    line-height: 1.4;
    color: var(--c-text-muted);
}

.shop__reqs {
    display: flex;
    flex-wrap: wrap;
    gap: 2px var(--space-3);
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.shop__reason {
    font-size: 0.75rem;
    font-weight: 650;
    color: var(--c-text-muted);
}

.shop__reason.is-locked {
    color: #fca5a5;
}

.shop__reason.is-short {
    color: var(--fit-poor);
}

.shop__price {
    font-size: 1rem;
    font-weight: 800;
    white-space: nowrap;
}

.shop__price small {
    margin-left: 2px;
    font-size: 0.6875rem;
    font-weight: 650;
    color: var(--c-text-muted);
}

.shop__row.is-short .shop__price {
    color: var(--fit-poor);
}

.shop__toggle {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 50%;
    background: var(--c-surface-raised);
    color: var(--c-text);
    cursor: pointer;
}

.shop__row.is-available .shop__toggle:hover {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.shop__row.is-equipped .shop__toggle {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.shop__toggle:disabled {
    background: none;
    color: var(--c-text-faint);
    cursor: default;
}

.shop__toggle:focus-visible,
.shop__slot:focus-visible,
.shop__tabs button:focus-visible,
.shop__cats button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.shop__empty {
    padding-block: var(--space-4);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

@media (max-width: 480px) {
    .shop__row {
        grid-template-columns: 40px minmax(0, 1fr) 40px;
        padding-inline: 0;
    }

    .shop__row.is-equipped {
        padding-inline: var(--space-2);
    }

    .shop__price {
        grid-column: 2;
        grid-row: 2;
    }

    .shop__toggle {
        grid-column: 3;
        grid-row: 1 / span 2;
    }
}
</style>
