<script setup lang="ts">
export type SquadViewMode = 'collection' | 'xi'

defineProps<{ modelValue: SquadViewMode }>()
const emit = defineEmits<{ 'update:modelValue': [value: SquadViewMode] }>()

const views: { id: SquadViewMode; label: string }[] = [
    { id: 'collection', label: 'The collection' },
    { id: 'xi', label: 'Mekal XI' }
]
</script>

<template>
    <div class="switcher" role="tablist" aria-label="Squad view">
        <button
            v-for="view in views"
            :key="view.id"
            class="switcher__tab"
            type="button"
            role="tab"
            :aria-selected="modelValue === view.id"
            @click="emit('update:modelValue', view.id)"
        >
            {{ view.label }}
        </button>
    </div>
</template>

<style scoped>
.switcher {
    display: flex;
    align-items: baseline;
    gap: var(--space-5);
}

.switcher__tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 0 6px;
    border: 0;
    background: none;
    font-size: var(--fs-h3);
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    line-height: 1;
    text-transform: uppercase;
    color: var(--c-text-faint);
    cursor: pointer;
    transition: color var(--dur-fast);
}

.switcher__tab:hover,
.switcher__tab[aria-selected='true'] {
    color: var(--c-text);
}

.switcher__tab::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: var(--c-accent);
    transform: scaleX(0);
    transform-origin: left;
    transition: transform var(--dur-med) var(--ease-out);
}

.switcher__tab[aria-selected='true']::after {
    transform: scaleX(1);
}

.switcher__new {
    padding: 2px 5px;
    border-radius: 3px;
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-size: 0.5625rem;
    font-stretch: 100%;
    font-weight: 750;
    letter-spacing: 0.1em;
}

@media (prefers-reduced-motion: reduce) {
    .switcher__tab::after {
        transition: none;
    }
}
</style>
