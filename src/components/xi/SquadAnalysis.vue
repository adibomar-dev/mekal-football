<script setup lang="ts">
import { computed } from 'vue'
import { useSquadBuilder } from '@/composables/useSquadBuilder'
import type { SquadUnit } from '@/config/squadRules'
import { strengthTier } from '@/utils/squadAnalysis'

const builder = useSquadBuilder()

const UNITS: { id: SquadUnit; label: string }[] = [
    { id: 'attack', label: 'Attack' },
    { id: 'midfield', label: 'Midfield' },
    { id: 'defence', label: 'Defence' },
    { id: 'goalkeeping', label: 'Goalkeeping' }
]

const analysis = computed(() => builder.analysis.value)
const showBase = computed(() => analysis.value.averageBase !== null && analysis.value.averageBase !== analysis.value.averageEffective)
const empty = computed(() => analysis.value.total - analysis.value.filled)
const warnings = computed(() => {
    const list: { id: string; text: string; hint: string }[] = []
    if (empty.value > 0) list.push({ id: 'empty', text: `${empty.value} ${empty.value === 1 ? 'spot' : 'spots'} empty`, hint: 'Empty spots are not counted in the averages.' })
    return list
})
const units = computed(() =>
    UNITS.map((unit) => {
        const value = builder.strength.value[unit.id]
        return { ...unit, value, tier: value === null ? null : strengthTier(value) }
    })
)
</script>

<template>
    <section class="analysis" aria-labelledby="analysis-title">
        <h3 id="analysis-title" class="sr-only">Squad overview</h3>

        <div class="analysis__rating" title="Average effective overall of your starting XI, after position fit.">
            <span class="analysis__ring num" :class="{ 'is-empty': analysis.averageEffective === null }">{{ analysis.averageEffective ?? '—' }}</span>
            <span class="analysis__rating-text">
                <span class="analysis__label">Squad OVR</span>
                <span v-if="showBase" class="analysis__sub" title="Average base overall of assigned starters, before position fit.">Base <span class="num">{{ analysis.averageBase }}</span></span>
            </span>
        </div>

        <dl class="analysis__meta">
            <div class="analysis__metric">
                <dt class="analysis__label">Starting XI</dt>
                <dd>
                    <span class="analysis__value num">{{ analysis.filled }}<span class="analysis__of">/{{ analysis.total }}</span></span>
                    <span class="analysis__segments" aria-hidden="true">
                        <span v-for="index in analysis.total" :key="index" :class="{ 'is-on': index <= analysis.filled }" />
                    </span>
                </dd>
            </div>
            <div class="analysis__metric" title="Average position multiplier of assigned starters.">
                <dt class="analysis__label">Position fit</dt>
                <dd><span class="analysis__value num">{{ analysis.positionFit === null ? '—' : `${analysis.positionFit}%` }}</span></dd>
            </div>
        </dl>

        <ul class="analysis__units">
            <li v-for="unit in units" :key="unit.id" class="analysis__unit" :class="unit.tier ? `is-${unit.tier}` : 'is-empty'">
                <span class="analysis__unit-head">
                    <span class="analysis__label">{{ unit.label }}</span>
                    <span class="analysis__unit-value num">{{ unit.value ?? '—' }}</span>
                </span>
                <span class="analysis__track" aria-hidden="true"><span class="analysis__fill" :style="{ transform: `scaleX(${(unit.value ?? 0) / 99})` }" /></span>
            </li>
        </ul>

        <ul v-if="warnings.length" class="analysis__warnings" aria-label="Squad warnings">
            <li v-for="warning in warnings" :key="warning.id" class="analysis__warning" :title="warning.hint">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17v.01" /></svg>
                {{ warning.text }}
            </li>
        </ul>
    </section>
</template>

<style scoped>
.analysis {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-6);
    padding-top: var(--space-3);
    border-top: 1px solid var(--c-line);
}

.analysis__label {
    font-size: 0.75rem;
    font-weight: 600;
    white-space: nowrap;
    color: var(--c-text-muted);
}

.analysis__rating {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    cursor: help;
}

.analysis__ring {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    flex: none;
    border: 2px solid var(--c-accent);
    border-radius: 50%;
    background: var(--c-accent-soft);
    font-size: 1.5rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    color: var(--c-accent);
}

.analysis__ring.is-empty {
    border-color: var(--c-line-strong);
    background: none;
    color: var(--c-text-faint);
}

.analysis__rating-text {
    display: grid;
    gap: 3px;
}

.analysis__rating-text .analysis__label {
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--c-text);
}

.analysis__sub {
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.analysis__sub .num {
    font-weight: 700;
}

.analysis__meta {
    display: flex;
    gap: var(--space-5);
    margin: 0;
}

.analysis__metric {
    display: grid;
    gap: 4px;
}

.analysis__metric dd {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
}

.analysis__value {
    font-size: 1.25rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
}

.analysis__of {
    color: var(--c-text-faint);
}

.analysis__segments {
    display: flex;
    gap: 2px;
}

.analysis__segments span {
    width: 4px;
    height: 12px;
    border-radius: 1px;
    background: var(--c-surface-raised);
}

.analysis__segments span.is-on {
    background: var(--c-pitch);
}

.analysis__units {
    display: grid;
    grid-template-columns: repeat(4, minmax(72px, 1fr));
    flex: 1 1 360px;
    gap: var(--space-2) var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
}

.analysis__unit {
    --tier: var(--c-text-faint);

    display: grid;
    gap: 6px;
}

.analysis__unit.is-elite { --tier: var(--fit-good); }
.analysis__unit.is-strong { --tier: var(--fit-close); }
.analysis__unit.is-solid { --tier: var(--fit-okay); }
.analysis__unit.is-weak { --tier: var(--fit-poor); }

.analysis__unit-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
}

.analysis__unit-value {
    font-size: 1.125rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
}

.analysis__unit.is-empty .analysis__unit-value {
    color: var(--c-text-faint);
}

.analysis__track {
    height: 3px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--c-surface-raised);
}

.analysis__fill {
    display: block;
    height: 100%;
    background: var(--tier);
    opacity: 0.85;
    transform-origin: left;
    transition: transform 320ms var(--ease-out);
}

.analysis__warnings {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    flex-basis: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
}

.analysis__warning {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 10px 3px 8px;
    border-radius: var(--radius-pill);
    background: rgb(245 163 11 / 0.08);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--fit-okay);
    cursor: help;
}

.analysis__warning svg {
    width: 13px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

@media (max-width: 560px) {
    .analysis {
        gap: var(--space-3) var(--space-5);
    }

    .analysis__units {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        flex-basis: 100%;
        gap: var(--space-3) var(--space-5);
    }
}

@media (prefers-reduced-motion: reduce) {
    .analysis__fill {
        transition: none;
    }
}
</style>
