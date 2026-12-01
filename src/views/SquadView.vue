<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PLACEHOLDER_SQUAD } from '@/data/placeholderSquad'
import CardSkeleton from '@/components/cards/CardSkeleton.vue'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import SquadStats from '@/components/squad/SquadStats.vue'
import PositionTabs from '@/components/squad/PositionTabs.vue'
import RatingsInfo from '@/components/squad/RatingsInfo.vue'
import SquadViewSwitcher, { type SquadViewMode } from '@/components/squad/SquadViewSwitcher.vue'
import { filterPlayers, sortPlayers, usePlayers, type GroupFilter, type PlayerSort } from '@/composables/usePlayers'
import { site } from '@/config/site'
import crest from '@/assets/mekal-crest.png'

const SKELETON_COUNT = 8
const REFRESH_MS = 380
const SWITCH_MS = 320

const FormationView = defineAsyncComponent(() => import('@/components/xi/FormationView.vue'))
// TEMPORARY: remove with src/data/placeholderSquad.ts once simulation testing is complete.
const router = useRouter()
const route = useRoute()
const { players, loading, error, fetchPlayers, groupCounts } = usePlayers()
const xiPlayers = computed(() => (players.value.length ? [...players.value, ...PLACEHOLDER_SQUAD] : []))

const query = ref('')
const group = ref<GroupFilter>('ALL')
const sort = ref<PlayerSort>('overall')
const refreshing = ref(false)
const touch = ref(false)
const gridId = `squad-grid-${useId()}`
const view = ref<SquadViewMode>(route.query.view === 'xi' ? 'xi' : 'collection')
const xiOpened = ref(view.value === 'xi')
const switching = ref(false)
let switchTimer: ReturnType<typeof setTimeout> | undefined

const sorts: { id: PlayerSort; label: string }[] = [
    { id: 'overall', label: 'Highest rating' },
    { id: 'pac', label: 'Fastest' },
    { id: 'sho', label: 'Best shooting' },
    { id: 'pas', label: 'Best passing' },
    { id: 'dri', label: 'Best dribbling' },
    { id: 'def', label: 'Best defending' },
    { id: 'phy', label: 'Strongest' },
    { id: 'name', label: 'Name A–Z' }
]

const seasonLabel = computed(() => site.season.replace('/', '–'))
const ordered = computed(() => sortPlayers(players.value, sort.value))
const matchingIds = computed(() => new Set(filterPlayers(players.value, { query: query.value, group: group.value }).map((player) => player.id)))
const resultCount = computed(() => matchingIds.value.size)
const keeperGap = computed(() => group.value === 'GK' && !query.value.trim() && groupCounts.value.GK === 0)
const ready = computed(() => players.value.length > 0)
const stats = computed(() => [{ key: 'mekalistas', label: 'Mekalistas', value: players.value.length }])
const loadingSquad = computed(() => !players.value.length && (loading.value || !error.value))
const showSkeleton = computed(() => loadingSquad.value || refreshing.value || switching.value)
const skeletonCount = computed(() => (loadingSquad.value ? SKELETON_COUNT : Math.max(1, resultCount.value)))

let refreshTimer: ReturnType<typeof setTimeout> | undefined

const openPlayer = (slug: string) => router.push({ name: 'player', params: { slug } })

const setView = (next: SquadViewMode) => {
    if (next === view.value) return
    view.value = next
    if (next === 'xi') xiOpened.value = true
    switching.value = true
    clearTimeout(switchTimer)
    switchTimer = setTimeout(() => (switching.value = false), SWITCH_MS)
    router.replace({ query: { ...route.query, view: next === 'xi' ? 'xi' : undefined } })
}

const resetFilters = () => {
    query.value = ''
    group.value = 'ALL'
}

watch([query, group, sort], () => {
    if (!ready.value) return
    refreshing.value = true
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => (refreshing.value = false), REFRESH_MS)
})

onMounted(() => {
    touch.value = window.matchMedia('(hover: none)').matches
    fetchPlayers()
})

onBeforeUnmount(() => {
    clearTimeout(refreshTimer)
    clearTimeout(switchTimer)
})
</script>

<template>
    <main class="squad">
        <section class="squad__hero" aria-labelledby="squad-title">
            <div class="squad__art" aria-hidden="true">
                <svg class="squad__pitch" viewBox="0 0 1440 520" preserveAspectRatio="xMaxYMid slice" fill="none">
                    <line x1="1060" y1="0" x2="1060" y2="520" />
                    <circle cx="1060" cy="300" r="190" />
                    <circle cx="1060" cy="300" r="4" />
                    <path d="M1440 120h-150v360h150" />
                </svg>
                <span class="squad__texture" />
                <img class="squad__crest" :src="crest" alt="" width="437" height="457" />
            </div>

            <div class="container squad__hero-inner">
                <div class="squad__title">
                    <p class="squad__eyebrow">Mekal FC / Season {{ seasonLabel }}</p>
                    <h1 id="squad-title" class="display squad__headline">The <span class="accent">Mekalistas.</span></h1>
                </div>
                <SquadStats class="squad__stats" :stats="stats" :ready="ready" />
            </div>
        </section>

        <section class="container squad__collection" aria-labelledby="collection-title">
            <div class="squad__toolbar">
                <div class="squad__toolbar-head">
                    <h2 id="collection-title" class="sr-only">{{ view === 'xi' ? 'Mekal XI' : 'The collection' }}</h2>
                    <SquadViewSwitcher :model-value="view" @update:model-value="setView" />
                </div>

                <div v-show="view === 'collection'" class="squad__toolbar-actions">
                    <label class="squad__search">
                        <span class="sr-only">Search Mekalistas</span>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="11" cy="11" r="6.5" />
                            <path d="M16 16l4.5 4.5" />
                        </svg>
                        <input v-model="query" type="search" placeholder="Find a Mekalista..." autocomplete="off" spellcheck="false" />
                    </label>
                    <label class="squad__sort">
                        <span class="squad__sort-label">Sort</span>
                        <select v-model="sort">
                            <option v-for="option in sorts" :key="option.id" :value="option.id">{{ option.label }}</option>
                        </select>
                    </label>
                    <RatingsInfo />
                </div>

                <PositionTabs v-show="view === 'collection'" v-model="group" class="squad__tabs" :counts="ready ? groupCounts : undefined" :controls="gridId" />
            </div>

            <p v-if="error" class="squad__notice squad__notice--error">{{ error }}</p>

            <div v-show="view === 'collection'" class="squad__stage">
                <span class="squad__watermark" aria-hidden="true">Mekalista</span>

                <div v-if="showSkeleton" class="squad__grid" role="status" :aria-label="loadingSquad ? 'Loading the squad' : 'Updating results'">
                    <CardSkeleton v-for="index in skeletonCount" :key="index" />
                </div>

                <div v-else-if="ready && resultCount === 0" class="squad__empty" role="status">
                    <p class="squad__empty-title">
                        <template v-if="keeperGap">The goal is currently <span class="accent">unguarded.</span></template>
                        <template v-else>No Mekalistas <span class="accent">found.</span></template>
                    </p>
                    <p class="squad__empty-body">{{ keeperGap ? 'No keepers in the squad yet.' : 'Try a different search or position.' }}</p>
                    <button class="squad__reset" type="button" @click="resetFilters">Show all Mekalistas</button>
                </div>

                <div v-show="!showSkeleton" :id="gridId" class="squad__grid" role="tabpanel" :aria-label="`${resultCount} Mekalistas`">
                    <PlayerCard
                        v-for="player in ordered"
                        v-show="matchingIds.has(player.id)"
                        :key="player.id"
                        :player="player"
                        interactive
                        :holo="!touch"
                        @click="openPlayer(player.slug)"
                    />
                </div>
            </div>

            <div v-if="view === 'xi' && (switching || loadingSquad)" class="squad__xi-skeleton" role="status" aria-label="Loading Mekal XI">
                <span class="shimmer squad__sk squad__sk--title" />
                <span class="shimmer squad__sk squad__sk--bar" />
                <div class="squad__xi-skeleton-board">
                    <span class="shimmer squad__sk squad__sk--pitch" />
                    <span class="shimmer squad__sk squad__sk--panel" />
                </div>
            </div>
            <FormationView v-if="xiOpened" v-show="view === 'xi' && !switching && !loadingSquad" :players="xiPlayers" />
        </section>
    </main>
</template>

<style scoped>
.squad__xi-skeleton {
    display: grid;
    gap: var(--space-4);
    padding-top: var(--space-2);
}

.squad__sk {
    display: block;
    border-radius: 6px;
    background: var(--c-surface);
}

.squad__sk--title {
    width: min(420px, 70%);
    height: 64px;
}

.squad__sk--bar {
    height: 44px;
}

.squad__xi-skeleton-board {
    display: grid;
    grid-template-columns: minmax(0, 45fr) minmax(340px, 55fr);
    gap: 28px;
}

.squad__sk--pitch {
    aspect-ratio: 0.8;
    max-height: calc(100svh - 180px);
}

.squad__sk--panel {
    height: 100%;
}

@media (max-width: 960px) {
    .squad__xi-skeleton-board {
        grid-template-columns: minmax(0, 1fr);
    }

    .squad__sk--panel {
        display: none;
    }
}

.squad {
    padding-bottom: var(--section-gap);
}

.squad__hero {
    position: relative;
    overflow: hidden;
    isolation: isolate;
    padding-block: var(--space-7) var(--space-6);
}

.squad__art {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
}

.squad__pitch {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    stroke: rgb(248 250 252 / 0.05);
    stroke-width: 1.5;
}

.squad__texture {
    position: absolute;
    inset: 0 0 0 45%;
    background: repeating-linear-gradient(115deg, transparent 0 22px, rgb(245 163 11 / 0.035) 22px 23px);
    mask-image: linear-gradient(to right, transparent, #000 40%);
    -webkit-mask-image: linear-gradient(to right, transparent, #000 40%);
}

.squad__crest {
    position: absolute;
    right: max(-4%, calc((100vw - var(--container)) / 2 - 140px));
    top: 50%;
    width: clamp(320px, 34vw, 520px);
    height: auto;
    translate: 0 -50%;
    filter: grayscale(1);
    opacity: 0.06;
}

.squad__hero-inner {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: var(--space-6);
}

.squad__title {
    display: grid;
    gap: var(--space-3);
}

.squad__eyebrow {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--c-accent);
}

.squad__eyebrow::before {
    content: '';
    width: 32px;
    height: 1px;
    background: currentColor;
}

.squad__headline {
    line-height: 0.88;
}

.squad__dek {
    font-size: var(--fs-lead);
    color: var(--c-text-muted);
}

.squad__collection {
    display: grid;
    gap: var(--space-5);
}

.squad__toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: var(--space-4) var(--space-6);
}

.squad__toolbar-head {
    display: flex;
    align-items: baseline;
    gap: var(--space-4);
}

.squad__label {
    font-size: var(--fs-h3);
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    line-height: 1;
    text-transform: uppercase;
}

.squad__count {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.squad__toolbar-actions {
    display: flex;
    align-items: center;
    gap: var(--space-5);
}

.squad__search {
    position: relative;
    display: flex;
    align-items: center;
    width: 240px;
    border-bottom: 1px solid var(--c-line-strong);
    transition: border-color var(--dur-fast);
}

.squad__search:focus-within {
    border-color: var(--c-accent);
}

.squad__search svg {
    flex: none;
    width: 16px;
    fill: none;
    stroke: var(--c-text-muted);
    stroke-width: 1.8;
    stroke-linecap: round;
}

.squad__search input {
    width: 100%;
    padding: 5px 0 5px var(--space-2);
    border: 0;
    background: transparent;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
}

.squad__search input::placeholder {
    color: var(--c-text-faint);
}

.squad__search input:focus {
    outline: none;
}

.squad__sort {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fs-small);
}

.squad__sort-label {
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-faint);
}

.squad__sort select {
    padding: 5px 22px 5px 0;
    border: 0;
    border-bottom: 1px solid var(--c-line-strong);
    background:
        linear-gradient(45deg, transparent 50%, var(--c-text-muted) 50%) right 6px center / 5px 5px no-repeat,
        linear-gradient(-45deg, transparent 50%, var(--c-text-muted) 50%) right 1px center / 5px 5px no-repeat;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 600;
    appearance: none;
    cursor: pointer;
}

.squad__sort select:focus-visible {
    outline: none;
    border-color: var(--c-accent);
}

.squad__sort option {
    background: var(--c-surface);
}

.squad__tabs {
    grid-column: 1 / -1;
}

.squad__notice {
    padding-left: var(--space-3);
    border-left: 2px solid var(--c-accent);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.squad__notice--error {
    border-color: var(--c-danger);
    color: var(--c-danger);
}

.squad__stage {
    position: relative;
    isolation: isolate;
    padding-top: var(--space-4);
}

.squad__watermark {
    position: absolute;
    top: 0;
    left: 50%;
    z-index: -1;
    translate: -50% 0;
    font-size: clamp(6rem, 2rem + 13vw, 15rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.8;
    letter-spacing: -0.01em;
    text-transform: uppercase;
    white-space: nowrap;
    color: transparent;
    -webkit-text-stroke: 1px rgb(248 250 252 / 0.05);
    pointer-events: none;
    user-select: none;
}

.squad__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    justify-items: center;
    gap: var(--space-7) var(--space-5);
    padding-block: var(--space-2) var(--space-4);
}

.squad__empty {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    padding-block: var(--space-8);
    text-align: center;
}

.squad__empty-title {
    font-size: var(--fs-h2);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
}

.squad__empty-body {
    color: var(--c-text-muted);
}

.squad__reset {
    margin-top: var(--space-3);
    padding: 4px 0;
    border: 0;
    border-bottom: 1px solid rgb(245 163 11 / 0.5);
    background: none;
    font-size: var(--fs-small);
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--c-accent);
    cursor: pointer;
}

@media (max-width: 1100px) {
    .squad__grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}

@media (max-width: 900px) {
    .squad__hero-inner,
    .squad__toolbar {
        grid-template-columns: 1fr;
    }

    .squad__toolbar-actions {
        flex-wrap: wrap;
        gap: var(--space-3) var(--space-5);
    }

    .squad__search {
        flex: 1 1 100%;
        width: auto;
    }

    .squad__grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .squad__grid :deep(.card),
    .squad__grid :deep(.ghost) {
        --w: min(260px, 42vw);
    }
}

@media (max-width: 560px) {
    .squad__hero {
        padding-block: var(--space-5) var(--space-5);
    }

    .squad__headline {
        font-size: clamp(2.75rem, 1rem + 10vw, 3.75rem);
    }

    .squad__dek {
        font-size: 1rem;
    }

    .squad__crest {
        right: -30%;
        width: 75vw;
    }

    .squad__grid {
        grid-template-columns: 1fr;
        row-gap: var(--space-6);
    }

    .squad__grid :deep(.card),
    .squad__grid :deep(.ghost) {
        --w: min(300px, 80vw);
    }
}
</style>
