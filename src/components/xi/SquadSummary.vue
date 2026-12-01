<script setup lang="ts">
import { computed } from 'vue'
import { FORMATIONS } from '@/data/formations'
import { useSquadBuilder } from '@/composables/useSquadBuilder'

const builder = useSquadBuilder()

const formation = computed({ get: () => builder.formationId.value, set: (id: string) => builder.setFormation(id) })
const slotCount = computed(() => builder.formation.value.slots.length)
const benchFilled = computed(() => builder.benchPlayers.value.filter(Boolean).length)
</script>

<template>
    <div class="summary">
        <label class="summary__formation">
            <span class="summary__label">Formation</span>
            <select v-model="formation">
                <option v-for="option in FORMATIONS" :key="option.id" :value="option.id">{{ option.label }}</option>
            </select>
        </label>

        <dl class="summary__stats">
            <div class="summary__stat summary__stat--ovr">
                <dt class="summary__label" title="Average effective overall of your starting XI, after position fit. Not an official team rating.">Avg. OVR</dt>
                <dd class="summary__value num">{{ builder.averageRating.value ?? '—' }}</dd>
            </div>
            <div class="summary__stat">
                <dt class="summary__label">Starting XI</dt>
                <dd class="summary__value num">{{ builder.filled.value }}<span class="summary__of">/{{ slotCount }}</span></dd>
            </div>
            <div class="summary__stat">
                <dt class="summary__label">Bench</dt>
                <dd class="summary__value num">{{ benchFilled }}<span class="summary__of">/{{ builder.benchPlayers.value.length }}</span></dd>
            </div>
        </dl>
    </div>
</template>

<style scoped>
.summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-6);
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--c-line);
}

.summary__label {
    display: block;
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.summary__formation {
    display: flex;
    align-items: center;
    gap: var(--space-3);
}

.summary__formation select {
    min-height: 40px;
    padding: 4px 30px 4px 12px;
    border: 1px solid var(--c-line-strong);
    border-radius: 6px;
    background:
        linear-gradient(45deg, transparent 50%, var(--c-text-muted) 50%) right 15px center / 6px 6px no-repeat,
        linear-gradient(-45deg, transparent 50%, var(--c-text-muted) 50%) right 9px center / 6px 6px no-repeat,
        var(--c-surface);
    color: var(--c-text);
    font: inherit;
    font-size: 1.25rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    appearance: none;
    cursor: pointer;
    transition: border-color var(--dur-fast);
}

.summary__formation select:hover,
.summary__formation select:focus-visible {
    outline: none;
    border-color: var(--c-text-muted);
}

.summary__formation option {
    background: var(--c-surface);
    font-size: 1rem;
}

.summary__stats {
    display: flex;
    margin: 0 0 0 auto;
}

.summary__stat {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    padding-inline: var(--space-4);
}

.summary__stat:last-child {
    padding-right: 0;
}

.summary__stat + .summary__stat {
    border-left: 1px solid var(--c-line);
}

.summary__value {
    margin: 0;
    font-size: 1.375rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
}

.summary__stat--ovr .summary__value {
    color: var(--c-accent);
}

.summary__of {
    color: var(--c-text-faint);
}

@media (max-width: 560px) {
    .summary {
        gap: var(--space-3);
    }

    .summary__formation .summary__label {
        display: none;
    }

    .summary__stats {
        flex: 1;
        justify-content: space-between;
        margin: 0;
    }

    .summary__stat {
        flex-direction: column;
        gap: 4px;
        padding-inline: var(--space-3);
    }

    .summary__stat:first-child {
        padding-left: 0;
    }
}
</style>
