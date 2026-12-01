<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { AVAILABILITY_TABS, type Availability } from '@/utils/squadSelection'

const props = defineProps<{ modelValue: Availability; counts: Record<Availability, number>; controls: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: Availability] }>()

const list = ref<HTMLElement | null>(null)

const onKeydown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const index = AVAILABILITY_TABS.findIndex((tab) => tab.id === props.modelValue)
    const next = AVAILABILITY_TABS[(index + step + AVAILABILITY_TABS.length) % AVAILABILITY_TABS.length]!
    emit('update:modelValue', next.id)
    nextTick(() => list.value?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus())
}
</script>

<template>
    <div ref="list" class="availability" role="tablist" aria-label="Filter by squad status" @keydown="onKeydown">
        <button
            v-for="tab in AVAILABILITY_TABS"
            :key="tab.id"
            class="availability__tab"
            type="button"
            role="tab"
            :data-tab="tab.id"
            :aria-selected="modelValue === tab.id"
            :aria-controls="controls"
            :tabindex="modelValue === tab.id ? 0 : -1"
            @click="emit('update:modelValue', tab.id)"
        >
            {{ tab.label }}<span class="availability__count num">{{ counts[tab.id] }}</span>
        </button>
    </div>
</template>

<style scoped>
.availability {
    display: flex;
    gap: var(--space-4);
    border-bottom: 1px solid var(--c-line);
    overflow-x: auto;
    scrollbar-width: none;
}

.availability__tab {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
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
    transition: color var(--dur-fast), border-color var(--dur-fast);
}

.availability__tab:hover {
    color: var(--c-text);
}

.availability__tab[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.availability__tab:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.availability__count {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.availability__tab[aria-selected='true'] .availability__count {
    color: var(--c-accent);
}

@media (prefers-reduced-motion: reduce) {
    .availability__tab {
        transition: none;
    }
}
</style>
