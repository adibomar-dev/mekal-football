<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { GroupFilter } from '@/composables/usePlayers'

const props = defineProps<{ modelValue: GroupFilter; counts?: Record<GroupFilter, number>; controls: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: GroupFilter] }>()

const tabs: { id: GroupFilter; short: string; label: string }[] = [
    { id: 'ALL', short: 'All', label: 'All positions' },
    { id: 'FWD', short: 'Att', label: 'Attackers' },
    { id: 'MID', short: 'Mid', label: 'Midfielders' },
    { id: 'DEF', short: 'Def', label: 'Defenders' },
    { id: 'GK', short: 'GK', label: 'Goalkeepers' }
]

const list = ref<HTMLElement | null>(null)
const indicator = ref<HTMLElement | null>(null)
let resizeObserver: ResizeObserver | undefined

const placeIndicator = () => {
    const active = list.value?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!active || !indicator.value) return
    indicator.value.style.transform = `translateX(${active.offsetLeft}px) scaleX(${active.offsetWidth})`
}

const select = (id: GroupFilter) => emit('update:modelValue', id)

const onKeydown = (event: KeyboardEvent) => {
    const index = tabs.findIndex((tab) => tab.id === props.modelValue)
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    if (!next) return
    select(next.id)
    nextTick(() => list.value?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus())
}

watch(() => props.modelValue, () => nextTick(() => {
    placeIndicator()
    list.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}))

onMounted(() => {
    placeIndicator()
    resizeObserver = new ResizeObserver(placeIndicator)
    if (list.value) resizeObserver.observe(list.value)
    document.fonts?.ready.then(placeIndicator)
})

onBeforeUnmount(() => resizeObserver?.disconnect())
</script>

<template>
    <div class="tabs">
        <div ref="list" class="tabs__list" role="tablist" aria-label="Filter by position" @keydown="onKeydown">
            <button
                v-for="tab in tabs"
                :key="tab.id"
                class="tabs__tab"
                type="button"
                role="tab"
                :data-tab="tab.id"
                :aria-selected="modelValue === tab.id"
                :aria-controls="controls"
                :aria-label="counts ? `${tab.label}, ${counts[tab.id]} players` : tab.label"
                :title="tab.label"
                :tabindex="modelValue === tab.id ? 0 : -1"
                @click="select(tab.id)"
            >
                <span class="tabs__name" aria-hidden="true">{{ tab.short }}</span>
                <span v-if="counts" class="tabs__count num" aria-hidden="true">{{ counts[tab.id] }}</span>
            </button>
            <span ref="indicator" class="tabs__indicator" aria-hidden="true" />
        </div>
    </div>
</template>

<style scoped>
.tabs {
    position: relative;
    border-bottom: 1px solid var(--c-line);
}

.tabs__list {
    position: relative;
    display: flex;
    gap: var(--space-6);
    overflow-x: auto;
    scrollbar-width: none;
}

.tabs__list::-webkit-scrollbar {
    display: none;
}

.tabs__tab {
    flex: none;
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    padding: var(--space-3) 0;
    border: 0;
    background: none;
    font-size: var(--fs-small);
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--c-text-muted);
    cursor: pointer;
    transition: color var(--dur-fast);
}

.tabs__tab:hover,
.tabs__tab[aria-selected='true'] {
    color: var(--c-text);
}

.tabs__count {
    font-size: var(--fs-label);
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--c-text-faint);
    transition: color var(--dur-fast);
}

.tabs__tab[aria-selected='true'] .tabs__count {
    color: var(--c-accent);
}

.tabs__indicator {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 2px;
    background: var(--c-accent);
    transform-origin: left center;
    transition: transform var(--dur-med) var(--ease-out);
    pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
    .tabs__indicator {
        transition: none;
    }
}
</style>
