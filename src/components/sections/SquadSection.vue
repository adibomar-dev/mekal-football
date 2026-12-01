<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import { usePlayers } from '@/composables/usePlayers'
import { site } from '@/config/site'

const router = useRouter()
const { loading, error, fetchPlayers, featured } = usePlayers()

const cards = computed(() => featured(site.featuredCount))

const openPlayer = (slug: string) => router.push({ name: 'player', params: { slug } })

onMounted(() => fetchPlayers())
</script>

<template>
    <section class="squad container" aria-labelledby="squad-title">
        <header class="squad__head">
            <div class="squad__intro">
                <p class="eyebrow">The people behind the badge</p>
                <h2 id="squad-title" class="h1">Meet the <span class="accent">Mekalistas.</span></h2>
                <p class="squad__dek">The ratings are debatable. The brotherhood isn't.</p>
            </div>
            <RouterLink class="btn btn--secondary squad__cta" to="/squad">Explore the squad <span aria-hidden="true">→</span></RouterLink>
        </header>

        <p v-if="error" class="muted">{{ error }}</p>
        <div v-else class="squad__rail" :aria-busy="loading">
            <PlayerCard v-for="player in cards" :key="player.id" :player="player" variant="compact" interactive @click="openPlayer(player.slug)" />
        </div>
    </section>
</template>

<style scoped>
.squad {
    display: grid;
    gap: var(--space-6);
}

.squad__head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: end;
    gap: var(--space-4) var(--space-6);
}

.squad__intro {
    display: grid;
    gap: var(--space-3);
}

.squad__dek {
    font-size: var(--fs-lead);
    color: var(--c-text-muted);
}

.squad__cta {
    flex: none;
}

.squad__rail {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    justify-items: center;
    gap: var(--space-5);
    padding-block: var(--space-2);
}

@media (max-width: 1080px) {
    .squad__rail {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        row-gap: var(--space-6);
    }
}

@media (max-width: 560px) {
    .squad__rail {
        display: flex;
        gap: var(--space-4);
        overflow-x: auto;
        scroll-snap-type: x mandatory;
        margin-inline: calc(var(--gutter) * -1);
        padding: var(--space-4) var(--gutter);
        scroll-padding-inline: var(--gutter);
    }

    .squad__rail > * {
        flex: none;
        scroll-snap-align: start;
    }
}
</style>
