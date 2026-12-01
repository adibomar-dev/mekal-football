<script setup lang="ts">
import { computed, ref } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import { PLAYSTYLE_CATEGORIES, PLAYSTYLE_CATEGORY_LABELS, type PlaystyleCategory } from '@/constants/playstyles'
import { RECOMMENDED_PLAYSTYLES } from '@/config/playstyleRecommendations'
import type { Registration } from '@/composables/useRegistration'
import type { Attribute } from '@/types/player'
import { eligiblePlaystyles, getPlaystyle, playstyleCost } from '@/utils/playerBuild'
import { statLabels } from '@/utils/playerRating'

type Filter = 'all' | 'recommended' | 'available' | 'equipped'

const FILTERS: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'recommended', label: 'Recommended' },
    { id: 'available', label: 'Available' },
    { id: 'equipped', label: 'Equipped' }
]

const props = defineProps<{ registration: Registration }>()

const reg = props.registration
const filter = ref<Filter>('recommended')
const category = ref<PlaystyleCategory | 'any'>('any')

const position = computed(() => reg.draft.position ?? 'ST')
const labels = computed(() => statLabels(position.value))
const recommended = computed(() => new Set(RECOMMENDED_PLAYSTYLES[position.value]))
const eligible = computed(() => (reg.playerType.value ? eligiblePlaystyles(reg.playerType.value) : []))
const categories = computed(() => PLAYSTYLE_CATEGORIES.filter((id) => eligible.value.some((playstyle) => playstyle.category === id)))
const equipped = computed(() => reg.draft.playstyles.map((id) => getPlaystyle(id)).filter((playstyle) => playstyle != null))

const rows = computed(() =>
    eligible.value
        .map((playstyle) => {
            const block = reg.blockFor(playstyle.id)
            const cost = playstyleCost(playstyle.id, reg.config)
            const requirements = (Object.entries(playstyle.requires) as [Attribute, number][]).map(([key, value]) => ({ key, label: labels.value[key], value, met: reg.draft.attributes[key] >= value }))
            const state = block === 'owned' ? 'equipped' : block === 'requirement' ? 'locked' : block === 'points' ? 'short' : block === 'limit' ? 'full' : 'available'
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

const counts = computed(() => ({
    all: eligible.value.length,
    recommended: eligible.value.filter((playstyle) => recommended.value.has(playstyle.id)).length,
    available: eligible.value.filter((playstyle) => reg.blockFor(playstyle.id) === null).length,
    equipped: reg.draft.playstyles.length
}))

const STATUS: Record<string, string> = { equipped: 'Equipped', locked: 'Locked', short: 'Not enough PP', full: 'Slots full', available: '' }

const statusFor = (row: (typeof rows.value)[number]) => {
    if (row.state === 'short') return `Needs ${row.cost} PP`
    if (row.state === 'full') return `Max ${reg.config.maximumPlaystyles} equipped`
    return STATUS[row.state] ?? ''
}

const toggle = (id: string, state: string) => {
    if (state === 'available' || state === 'equipped') reg.togglePlaystyle(id)
}
</script>

<template>
    <section class="shop" aria-labelledby="shop-title">
        <h2 id="shop-title" class="sr-only">Playstyles</h2>

        <div class="shop__equipped">
            <p class="shop__equipped-label">Equipped <span class="num">{{ reg.draft.playstyles.length }}/{{ reg.config.maximumPlaystyles }}</span></p>
            <ul v-if="equipped.length" class="shop__equipped-list">
                <li v-for="playstyle in equipped" :key="playstyle.id">
                    <button type="button" class="shop__chip" :aria-label="`Remove ${playstyle.name}, refund ${playstyleCost(playstyle.id, reg.config)} PP`" @click="reg.togglePlaystyle(playstyle.id)">
                        <PlaystyleIcon :id="playstyle.id" :size="26" :tooltip="false" />
                        <span>{{ playstyle.name }}</span>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                    </button>
                </li>
            </ul>
            <p v-else class="shop__muted">None yet. Raw ability is a build too.</p>
        </div>

        <div class="shop__filters">
            <div class="shop__tabs" role="tablist" aria-label="Filter playstyles">
                <button v-for="item in FILTERS" :key="item.id" type="button" role="tab" :aria-selected="filter === item.id" @click="filter = item.id">
                    {{ item.label }} <span class="num">{{ counts[item.id] }}</span>
                </button>
            </div>
            <label class="shop__category">
                <span class="sr-only">Category</span>
                <select v-model="category">
                    <option value="any">All categories</option>
                    <option v-for="id in categories" :key="id" :value="id">{{ PLAYSTYLE_CATEGORY_LABELS[id] }}</option>
                </select>
            </label>
        </div>

        <ul class="shop__list">
            <li v-for="row in rows" :key="row.playstyle.id">
                <button
                    class="shop__row"
                    :class="`is-${row.state}`"
                    type="button"
                    :aria-pressed="row.state === 'equipped'"
                    :aria-disabled="row.state !== 'available' && row.state !== 'equipped'"
                    :aria-label="`${row.playstyle.name}, ${row.cost} PP. ${row.playstyle.description} ${row.state === 'equipped' ? 'Equipped. Select to remove and refund.' : statusFor(row)}`"
                    @click="toggle(row.playstyle.id, row.state)"
                >
                    <PlaystyleIcon :id="row.playstyle.id" :size="40" :tooltip="false" />
                    <span class="shop__body">
                        <span class="shop__name">{{ row.playstyle.name }}<span v-if="row.recommended && filter !== 'recommended'" class="shop__tag">Recommended</span></span>
                        <span class="shop__text">{{ row.playstyle.description }}</span>
                        <span class="shop__reqs">
                            <span v-for="req in row.requirements" :key="req.key" :class="{ 'is-met': req.met }">{{ req.label }} {{ req.value }}</span>
                            <span v-if="statusFor(row) && row.state !== 'equipped'" class="shop__status">{{ statusFor(row) }}</span>
                        </span>
                    </span>
                    <span class="shop__price">
                        <span class="num">{{ row.state === 'equipped' ? `+${row.cost}` : row.cost }}</span>
                        <small>{{ row.state === 'equipped' ? 'refund' : 'PP' }}</small>
                    </span>
                    <span class="shop__mark" aria-hidden="true">
                        <svg v-if="row.state === 'equipped'" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                        <svg v-else-if="row.state === 'locked'" viewBox="0 0 24 24"><rect x="6" y="11" width="12" height="9" rx="1.5" /><path d="M9 11V8a3 3 0 0 1 6 0v3" /></svg>
                        <svg v-else-if="row.state === 'available'" viewBox="0 0 24 24"><path d="M12 6v12M6 12h12" /></svg>
                    </span>
                </button>
            </li>
            <li v-if="!rows.length" class="shop__muted shop__empty">{{ filter === 'equipped' ? 'Nothing equipped yet.' : filter === 'available' ? 'Nothing you can afford or unlock right now. Raise attributes or free up PP.' : 'No playstyles here.' }}</li>
        </ul>
    </section>
</template>

<style scoped>
.shop {
    display: grid;
    gap: var(--space-3);
}

.shop__equipped {
    display: grid;
    gap: var(--space-2);
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--c-line);
}

.shop__equipped-label {
    font-size: var(--fs-small);
    font-weight: 650;
    color: var(--c-text-muted);
}

.shop__equipped-label .num {
    color: var(--c-text);
}

.shop__equipped-list {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    list-style: none;
}

.shop__chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 2px 8px 2px 4px;
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
}

.shop__chip:hover {
    border-color: var(--c-line-strong);
}

.shop__chip svg {
    width: 14px;
    fill: none;
    stroke: var(--c-text-muted);
    stroke-width: 2;
    stroke-linecap: round;
}

.shop__chip:focus-visible,
.shop__tabs button:focus-visible,
.shop__row:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.shop__filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--c-line);
}

.shop__tabs {
    display: flex;
    gap: var(--space-4);
    overflow-x: auto;
    scrollbar-width: none;
}

.shop__tabs button {
    flex: none;
    min-height: 38px;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.shop__tabs button .num {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.shop__tabs button[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.shop__category {
    padding-bottom: 6px;
}

.shop__category select {
    min-height: 32px;
    padding: 0 22px 0 8px;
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
}

.shop__list {
    display: grid;
    list-style: none;
}

.shop__row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto 20px;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: var(--space-2) var(--space-1);
    border: 0;
    border-bottom: 1px solid var(--c-line);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.shop__row:hover {
    background: rgb(248 250 252 / 0.03);
}

.shop__row[aria-disabled='true'] {
    cursor: default;
}

.shop__row[aria-disabled='true']:hover {
    background: none;
}

.shop__row.is-locked :deep(.playstyle),
.shop__row.is-short :deep(.playstyle),
.shop__row.is-full :deep(.playstyle) {
    opacity: 0.45;
}

.shop__body {
    display: grid;
    gap: 2px;
    min-width: 0;
}

.shop__name {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    font-size: 0.875rem;
    font-weight: 700;
}

.shop__row.is-locked .shop__name,
.shop__row.is-short .shop__name,
.shop__row.is-full .shop__name {
    color: var(--c-text-muted);
}

.shop__tag {
    font-size: 0.6875rem;
    font-weight: 650;
    color: var(--c-accent);
}

.shop__text {
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.shop__reqs {
    display: flex;
    flex-wrap: wrap;
    gap: 2px var(--space-3);
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-danger);
}

.shop__reqs .is-met {
    color: var(--fit-good);
}

.shop__status {
    color: var(--c-text-faint);
}

.shop__price {
    display: grid;
    justify-items: end;
    line-height: 1.1;
}

.shop__price .num {
    font-size: 1rem;
    font-weight: 800;
}

.shop__row.is-equipped .shop__price .num {
    color: var(--fit-good);
}

.shop__row.is-short .shop__price .num {
    color: var(--c-danger);
}

.shop__price small {
    font-size: 0.6875rem;
    color: var(--c-text-faint);
}

.shop__mark svg {
    width: 18px;
    fill: none;
    stroke: var(--c-text-muted);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.shop__row.is-equipped .shop__mark svg {
    stroke: var(--c-accent);
}

.shop__muted {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.shop__empty {
    padding-block: var(--space-4);
}
</style>
