<script setup lang="ts">
interface Stat {
    key: string
    label: string
    value: number
}

defineProps<{ stats: Stat[]; ready: boolean }>()

const format = (value: number) => value.toLocaleString('en-MY')
</script>

<template>
    <dl class="stats" aria-label="Squad totals" :aria-busy="!ready">
        <div v-for="stat in stats" :key="stat.key" class="stats__item">
            <dt class="stats__label">{{ stat.label }}</dt>
            <dd class="stats__value num">
                <span v-if="ready">{{ format(stat.value) }}</span>
                <span v-else class="stats__placeholder shimmer" aria-label="Loading" />
            </dd>
        </div>
    </dl>
</template>

<style scoped>
.stats {
    display: flex;
    margin: 0;
}

.stats__item {
    display: flex;
    flex-direction: column-reverse;
    gap: var(--space-2);
    padding-inline: var(--space-6);
}

.stats__item:first-child {
    padding-left: 0;
}

.stats__item:last-child {
    padding-right: 0;
}

.stats__item + .stats__item {
    border-left: 1px solid var(--c-line);
}

.stats__label {
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.stats__value {
    margin: 0;
    font-size: clamp(2.5rem, 1.4rem + 2.8vw, 4.25rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.85;
    letter-spacing: -0.02em;
}

.stats__value > span {
    display: inline-block;
    min-width: 2ch;
}

.stats__placeholder {
    width: 2ch;
    height: 0.85em;
    border-radius: 4px;
    background: var(--c-surface-raised);
    vertical-align: bottom;
}

@media (max-width: 560px) {
    .stats {
        width: 100%;
    }

    .stats__item {
        flex: 1;
        padding-inline: var(--space-4);
    }
}
</style>
