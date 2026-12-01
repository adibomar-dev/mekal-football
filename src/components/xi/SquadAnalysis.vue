<script setup lang="ts">
import { computed } from 'vue'
import { useSquadBuilder } from '@/composables/useSquadBuilder'
import type { SquadUnit } from '@/config/squadRules'

const builder = useSquadBuilder()

const UNITS: { id: SquadUnit; label: string }[] = [
    { id: 'attack', label: 'Attack' },
    { id: 'midfield', label: 'Midfield' },
    { id: 'defence', label: 'Defence' },
    { id: 'goalkeeping', label: 'Goalkeeping' }
]

const analysis = computed(() => builder.analysis.value)
const stats = computed(() => [
    { label: 'Base OVR', value: analysis.value.averageBase ?? '—', hint: 'Average base overall of assigned starters.' },
    { label: 'Effective OVR', value: analysis.value.averageEffective ?? '—', hint: 'Average overall after position fit, starters only.', accent: true },
    { label: 'Position fit', value: analysis.value.positionFit === null ? '—' : `${analysis.value.positionFit}%`, hint: 'Average position multiplier of assigned starters.' },
    { label: 'Starting XI', value: `${analysis.value.filled}/${analysis.value.total}`, hint: analysis.value.complete ? 'Full starting XI.' : 'Empty spots are not counted in the averages.' },
    { label: 'Off position', value: analysis.value.outOfPosition, hint: 'Starters outside their registered positions.' }
])
const units = computed(() => UNITS.map((unit) => ({ ...unit, value: builder.strength.value[unit.id] })))
</script>

<template>
    <section class="analysis" aria-labelledby="analysis-title">
        <h3 id="analysis-title" class="sr-only">Squad analysis</h3>
        <dl class="analysis__stats">
            <div v-for="stat in stats" :key="stat.label" class="analysis__stat" :title="stat.hint">
                <dt>{{ stat.label }}</dt>
                <dd class="num" :class="{ 'is-accent': stat.accent }">{{ stat.value }}</dd>
            </div>
        </dl>
        <ul class="analysis__units">
            <li v-for="unit in units" :key="unit.id" class="analysis__unit" :class="{ 'is-empty': unit.value === null }">
                <span class="analysis__unit-label">{{ unit.label }}</span>
                <span class="analysis__track" aria-hidden="true"><span class="analysis__fill" :style="{ transform: `scaleX(${(unit.value ?? 0) / 99})` }" /></span>
                <span class="analysis__unit-value num">{{ unit.value ?? '—' }}</span>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.analysis {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    align-items: center;
    gap: var(--space-4) var(--space-6);
    padding-top: var(--space-3);
    border-top: 1px solid var(--c-line);
}

.analysis__stats {
    display: flex;
    flex-wrap: wrap;
    margin: 0;
}

.analysis__stat {
    display: grid;
    gap: 4px;
    padding-inline: var(--space-4);
    cursor: help;
}

.analysis__stat:first-child {
    padding-left: 0;
}

.analysis__stat + .analysis__stat {
    border-left: 1px solid var(--c-line);
}

.analysis__stat dt {
    font-size: 0.6875rem;
    font-weight: 600;
    white-space: nowrap;
    color: var(--c-text-muted);
}

.analysis__stat dd {
    margin: 0;
    font-size: 1.25rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
}

.analysis__stat dd.is-accent {
    color: var(--c-accent);
}

.analysis__units {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2) var(--space-5);
    margin: 0;
    padding: 0;
    list-style: none;
}

.analysis__unit {
    display: grid;
    grid-template-columns: 6.5em minmax(0, 1fr) 2em;
    align-items: center;
    gap: var(--space-2);
}

.analysis__unit-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--c-text-muted);
}

.analysis__track {
    height: 4px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--c-surface-raised);
}

.analysis__fill {
    display: block;
    height: 100%;
    background: var(--c-text);
    transform-origin: left;
    transition: transform 320ms var(--ease-out);
}

.analysis__unit-value {
    font-size: 1rem;
    font-stretch: 62%;
    font-weight: 900;
    text-align: right;
}

.analysis__unit.is-empty .analysis__unit-value {
    color: var(--c-text-faint);
}

@media (max-width: 1080px) {
    .analysis {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 560px) {
    .analysis__stats {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        row-gap: var(--space-3);
    }

    .analysis__stat,
    .analysis__stat:first-child {
        padding-inline: var(--space-2);
    }

    .analysis__stat:nth-child(3n + 1) {
        padding-left: 0;
        border-left: 0;
    }

    .analysis__units {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (prefers-reduced-motion: reduce) {
    .analysis__fill {
        transition: none;
    }
}
</style>
