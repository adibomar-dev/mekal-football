<script setup lang="ts">
import { computed } from 'vue'
import FormationSlot from '@/components/xi/FormationSlot.vue'
import { useSquadBuilder } from '@/composables/useSquadBuilder'

const builder = useSquadBuilder()

const filled = computed(() => builder.benchPlayers.value.filter(Boolean).length)
const selectedIndex = computed(() => (builder.target.value?.kind === 'bench' ? builder.target.value.index : -1))
const swapIndex = computed(() => (builder.swapFrom.value?.kind === 'bench' ? builder.swapFrom.value.index : -1))

const select = (index: number) => builder.select({ kind: 'bench', index })
</script>

<template>
    <section class="bench" aria-labelledby="bench-title">
        <header class="bench__head">
            <h3 id="bench-title" class="bench__title">Substitutes</h3>
            <span class="bench__count num">{{ filled }}/{{ builder.benchPlayers.value.length }}</span>
        </header>
        <ol class="bench__list">
            <li v-for="(player, index) in builder.benchPlayers.value" :key="player ? player.id : `sub-${index}`">
                <FormationSlot
                    :position="null"
                    :caption="`SUB ${index + 1}`"
                    :player="player"
                    :fit="null"
                    :captain="false"
                    :selected="selectedIndex === index"
                    :swapping="swapIndex >= 0 && swapIndex !== index"
                    :drop-key="`bench:${index}`"
                    @select="select(index)"
                />
            </li>
        </ol>
    </section>
</template>

<style scoped>
.bench {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-3) var(--space-4);
    border-radius: 4px;
    background: linear-gradient(180deg, #111816, #0c1210);
}

.bench__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
}

.bench__title {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--c-text-muted);
}

.bench__count {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-faint);
}

.bench__list {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: clamp(4px, 1.2cqw, 10px);
    margin: 0;
    padding: 0;
    list-style: none;
    container-type: inline-size;
}

.bench__list :deep(.slot__position) {
    font-size: max(0.6em, 9px);
}

@media (max-width: 560px) {
    .bench {
        padding-inline: var(--space-2);
    }

    .bench__list {
        gap: 4px;
    }
}
</style>
