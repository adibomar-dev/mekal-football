<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import PlaystyleShowcase from '@/components/player/PlaystyleShowcase.vue'
import ProfileCollectible from '@/components/profile/ProfileCollectible.vue'
import ProfileHero from '@/components/profile/ProfileHero.vue'
import ProfileInfo from '@/components/profile/ProfileInfo.vue'
import ProfileAttributes from '@/components/profile/ProfileAttributes.vue'
import PositionMap from '@/components/profile/PositionMap.vue'
import { usePlayers } from '@/composables/usePlayers'
import { vReveal } from '@/directives/reveal'
import type { Player } from '@/types/player'

const props = defineProps<{ slug: string }>()

const { players, fetchPlayer, fetchPlayers } = usePlayers()

const player = ref<Player | null>(null)
const loading = ref(true)
const touch = ref(false)
const hasPlaystyles = computed(() => !!player.value?.traits.length)
const sectionIndex = (section: 'overview' | 'playstyles') => String({ overview: 1, playstyles: 2 }[section]).padStart(2, '0')

const related = computed(() => {
    const current = player.value
    if (!current) return []
    const roles = new Set([current.position, ...current.profile.secondaryPositions])
    const closeness = (other: Player) => {
        if (other.position === current.position) return 0
        if (roles.has(other.position) || other.profile.secondaryPositions.some((position) => roles.has(position))) return 1
        return other.positionGroup === current.positionGroup ? 2 : 3
    }
    return players.value
        .filter((other) => other.id !== current.id)
        .map((other) => ({ other, score: closeness(other) }))
        .sort((a, b) => a.score - b.score || b.other.overall - a.other.overall)
        .slice(0, 4)
        .map(({ other }) => other)
})

const load = async (slug: string) => {
    loading.value = true
    player.value = await fetchPlayer(slug)
    loading.value = false
    document.title = player.value ? `${player.value.name} · Mekal FC` : 'Player not found · Mekal FC'
}

watch(() => props.slug, load, { immediate: true })

onMounted(() => {
    touch.value = window.matchMedia('(hover: none)').matches
    fetchPlayers()
})
</script>

<template>
    <main class="profile">
        <Transition name="profile-fade" mode="out-in">
            <div v-if="loading" class="profile__loading container" aria-busy="true">
                <span class="sr-only">Loading Mekalista…</span>
                <span class="profile__skel profile__skel--line shimmer" />
                <span class="profile__skel profile__skel--name shimmer" />
                <span class="profile__skel profile__skel--name profile__skel--short shimmer" />
                <span class="profile__skel profile__skel--line shimmer" />
            </div>

            <div v-else-if="!player" class="profile__missing container">
                <RouterLink to="/squad" class="profile__back muted">← Back to squad</RouterLink>
                <h1 class="h1">Mekalista not found</h1>
                <p class="muted">This player may not be approved yet, or the link is wrong.</p>
            </div>

            <article v-else :key="player.id">
                <ProfileHero :player="player" />

                <section class="profile__section container" aria-labelledby="overview-title">
                    <header v-reveal data-reveal="lift" class="profile__section-head">
                        <span class="profile__index num" aria-hidden="true">{{ sectionIndex('overview') }}</span>
                        <h2 id="overview-title" class="profile__title">Overview</h2>
                    </header>

                    <div class="profile__overview">
                        <div v-reveal data-reveal="lift" class="profile__panel profile__panel--profile">
                            <ProfileInfo :player="player" />
                            <div class="profile__positions">
                                <p class="profile__label">Preferred positions</p>
                                <PositionMap :primary="player.position" :secondary="player.profile.secondaryPositions" />
                            </div>
                        </div>

                        <div v-reveal="100" data-reveal="lift" class="profile__panel profile__panel--attrs">
                            <p class="profile__label">Attributes</p>
                            <ProfileAttributes :player="player" />
                        </div>
                    </div>
                </section>

                <section v-if="hasPlaystyles" class="profile__section profile__section--ruled container" aria-labelledby="playstyles-title">
                    <header v-reveal data-reveal="lift" class="profile__section-head">
                        <span class="profile__index num" aria-hidden="true">{{ sectionIndex('playstyles') }}</span>
                        <h2 id="playstyles-title" class="profile__title">Playstyles</h2>
                    </header>
                    <div v-reveal="80" data-reveal="lift">
                        <PlaystyleShowcase :traits="player.traits" />
                    </div>
                </section>

                <section v-if="player.profile.quote" v-reveal data-reveal="lift" class="profile__quote container" aria-label="In their words">
                    <blockquote>
                        <p>{{ player.profile.quote }}</p>
                        <footer>— {{ player.nickname ?? player.name }}</footer>
                    </blockquote>
                </section>

                <ProfileCollectible :player="player" :holo="!touch" />

                <section v-if="related.length" class="profile__related container" aria-labelledby="related-title">
                    <header class="profile__related-head">
                        <h2 id="related-title" class="profile__title">More Mekalistas</h2>
                        <RouterLink to="/squad" class="profile__squad-link">Full squad →</RouterLink>
                    </header>
                    <ul class="profile__related-list">
                        <li v-for="(other, index) in related" :key="other.id" v-reveal="index * 70" data-reveal="lift">
                            <RouterLink :to="{ name: 'player', params: { slug: other.slug } }" class="profile__related-link" :aria-label="`${other.name}, ${other.overall} ${other.position}`">
                                <PlayerCard :player="other" variant="compact" :holo="!touch" />
                            </RouterLink>
                        </li>
                    </ul>
                </section>
            </article>
        </Transition>
    </main>
</template>

<style scoped>
.profile {
    padding-bottom: var(--section-gap);
}

.profile-fade-enter-active,
.profile-fade-leave-active {
    transition: opacity 260ms var(--ease-out);
}

.profile-fade-enter-from,
.profile-fade-leave-to {
    opacity: 0;
}

.profile__loading {
    display: grid;
    gap: var(--space-4);
    padding-block: var(--space-7);
}

.profile__skel {
    display: block;
    border-radius: 4px;
    background: var(--c-surface);
}

.profile__skel--line {
    width: 160px;
    height: 14px;
}

.profile__skel--name {
    width: min(60%, 460px);
    height: clamp(48px, 7vw, 96px);
}

.profile__skel--short {
    width: min(40%, 300px);
}

.profile__missing {
    display: grid;
    gap: var(--space-3);
    padding-block: var(--space-7);
}

.profile__back {
    font-size: var(--fs-small);
    font-weight: 600;
}

.profile__section {
    display: grid;
    gap: var(--space-6);
    padding-block: clamp(48px, 6vw, 80px);
}

.profile__section--ruled {
    position: relative;
    padding-top: clamp(40px, 5vw, 64px);
}

.profile__section--ruled::before {
    content: '';
    position: absolute;
    top: 0;
    left: var(--gutter);
    right: var(--gutter);
    height: 1px;
    background: var(--c-line);
}

.profile__section-head {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
}

.profile__index {
    font-size: 0.8125rem;
    font-weight: 750;
    letter-spacing: 0.08em;
    color: var(--c-accent);
}

.profile__title {
    font-size: clamp(1.625rem, 1.3rem + 0.9vw, 2rem);
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    line-height: 1;
    text-transform: uppercase;
}

.profile__label {
    margin-bottom: var(--space-3);
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.profile__overview {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    gap: clamp(32px, 5vw, 80px);
    align-items: start;
}

.profile__panel {
    display: grid;
    align-content: start;
    gap: var(--space-6);
    min-width: 0;
}

.profile__panel--attrs {
    gap: 0;
    padding-left: clamp(24px, 4vw, 64px);
    border-left: 1px solid var(--c-line);
}

.profile__positions {
    max-width: 380px;
}

.profile__quote {
    padding-block: var(--space-5) clamp(48px, 6vw, 80px);
}

.profile__quote blockquote {
    max-width: 900px;
    margin: 0;
    padding-left: clamp(20px, 3vw, 40px);
    border-left: 3px solid var(--c-accent);
}

.profile__quote p {
    font-size: clamp(1.75rem, 1.2rem + 2.2vw, 3.25rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
    text-wrap: balance;
}

.profile__quote footer {
    margin-top: var(--space-3);
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.profile__related {
    display: grid;
    gap: var(--space-6);
    padding-top: clamp(56px, 7vw, 96px);
}

.profile__related-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
}

.profile__squad-link {
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--c-accent);
}

.profile__related-list {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
    margin: 0;
    padding: 0;
    list-style: none;
}

.profile__related-link {
    display: block;
    border-radius: 12px;
}

.profile__related-link:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 4px;
}

@media (max-width: 960px) {
    .profile__overview {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-7);
    }

    .profile__panel--attrs {
        padding: var(--space-6) 0 0;
        border-left: 0;
        border-top: 1px solid var(--c-line);
    }
}

@media (max-width: 760px) {
    .profile__section {
        gap: var(--space-5);
        padding-block: var(--space-7);
    }

    .profile__positions {
        max-width: none;
    }

    .profile__related-list {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-4);
    }

    .profile__related-list :deep(.card--compact) {
        --w: min(42vw, 200px);
    }
}

@media (prefers-reduced-motion: reduce) {
    .profile-fade-enter-active,
    .profile-fade-leave-active {
        transition: none;
    }
}
</style>
