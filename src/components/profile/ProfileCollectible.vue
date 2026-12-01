<script setup lang="ts">
import { computed, ref } from 'vue'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import CardShareBar from '@/components/cards/CardShareBar.vue'
import { vReveal } from '@/directives/reveal'
import type { Player } from '@/types/player'
import crest from '@/assets/mekal-crest.png'

const props = defineProps<{ player: Player; holo: boolean }>()

const card = ref<InstanceType<typeof PlayerCard> | null>(null)
const cardEl = computed(() => card.value?.el ?? null)

const facts = computed(() => [
    { label: 'Overall', value: String(props.player.overall) },
    { label: 'Position', value: props.player.position },
    { label: 'Number', value: props.player.shirtNumber ? `#${props.player.shirtNumber}` : null }
].filter((fact) => fact.value))
</script>

<template>
    <section class="collect" :class="`tier--${player.rarity}`" aria-labelledby="collect-title">
        <div class="collect__art" aria-hidden="true">
            <svg class="collect__pitch" viewBox="0 0 400 400" fill="none">
                <circle cx="200" cy="200" r="150" />
                <circle cx="200" cy="200" r="4" />
                <line x1="-600" y1="200" x2="1000" y2="200" />
            </svg>
            <span v-if="player.shirtNumber" class="collect__number num">{{ player.shirtNumber }}</span>
            <span class="collect__shard collect__shard--wide" />
            <span class="collect__shard collect__shard--thin" />
        </div>

        <div class="collect__inner container">
            <div v-reveal data-reveal="lift" class="collect__stage">
                <PlayerCard ref="card" :player="player" variant="export" :holo="holo" />
            </div>

            <div v-reveal="120" data-reveal="lift" class="collect__copy">
                <p class="collect__eyebrow">Mekal FC · Player collection</p>
                <h2 id="collect-title" class="collect__title">The Mekalista card</h2>
                <p class="collect__text">Your name. Your number. Our colours.</p>

                <dl class="collect__facts" :style="{ '--facts': facts.length }">
                    <div v-for="fact in facts" :key="fact.label" class="collect__fact">
                        <dt>{{ fact.label }}</dt>
                        <dd class="num">{{ fact.value }}</dd>
                    </div>
                </dl>

                <CardShareBar class="collect__actions" :player="player" :target="cardEl" />
            </div>
        </div>

        <footer class="collect__footer container">
            <img :src="crest" alt="" width="437" height="457" />
            <span>Official Mekal FC collectible</span>
        </footer>
    </section>
</template>

<style scoped>
.collect {
    --tier: var(--rarity-og-shard);

    position: relative;
    overflow: clip;
    isolation: isolate;
    padding-top: clamp(56px, 7vw, 96px);
    border-block: 1px solid var(--c-line);
    background:
        radial-gradient(36% 62% at 28% 50%, color-mix(in srgb, var(--tier) 14%, transparent), transparent 72%),
        var(--c-surface-sunken);
}

.tier--bronze { --tier: var(--rarity-bronze-shard); }
.tier--silver { --tier: var(--rarity-silver-shard); }
.tier--gold { --tier: var(--rarity-gold-shard); }
.tier--special { --tier: var(--rarity-special-shard); }
.tier--og { --tier: var(--rarity-og-shard); }

.collect__art {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
}

.collect__pitch {
    position: absolute;
    top: 46%;
    left: 28%;
    width: min(720px, 130vw);
    translate: -50% -50%;
    stroke: rgb(248 250 252 / 0.05);
    stroke-width: 1.5;
}

.collect__number {
    position: absolute;
    right: -2%;
    bottom: -12%;
    font-size: clamp(16rem, 8rem + 20vw, 30rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.8;
    letter-spacing: -0.04em;
    color: transparent;
    -webkit-text-stroke: 1.5px color-mix(in srgb, var(--tier) 22%, transparent);
    user-select: none;
}

.collect__shard {
    position: absolute;
    top: -30%;
    height: 170%;
    transform: rotate(24deg);
    transform-origin: top left;
}

.collect__shard--wide {
    left: 40%;
    width: 15%;
    background: linear-gradient(180deg, color-mix(in srgb, var(--tier) 9%, transparent), transparent 70%);
}

.collect__shard--thin {
    left: 61%;
    width: 2px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--tier) 45%, transparent), transparent 75%);
}

.collect__inner {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: clamp(32px, 7vw, 112px);
}

.collect__stage {
    display: grid;
    place-items: center;
    padding: var(--space-3);
}

.collect__copy {
    display: grid;
    justify-items: start;
    max-width: 460px;
}

.collect__eyebrow {
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--tier);
}

.collect__title {
    margin-top: var(--space-2);
    font-size: clamp(2rem, 1.5rem + 1.6vw, 3rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.95;
    text-transform: uppercase;
}

.collect__text {
    margin-top: var(--space-3);
    font-size: var(--fs-body);
    color: var(--c-text-muted);
}

.collect__facts {
    display: grid;
    grid-template-columns: repeat(var(--facts), minmax(0, 1fr));
    width: 100%;
    margin: var(--space-6) 0;
    border-block: 1px solid var(--c-line);
}

.collect__fact {
    display: grid;
    gap: 6px;
    padding: var(--space-4) var(--space-4) var(--space-4) 0;
}

.collect__fact + .collect__fact {
    padding-left: var(--space-4);
    border-left: 1px solid var(--c-line);
}

.collect__fact dt {
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.collect__fact dd {
    margin: 0;
    font-size: clamp(1.75rem, 1.4rem + 1vw, 2.25rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
}

.collect__fact:first-child dd {
    color: var(--tier);
}

.collect__footer {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-top: clamp(40px, 5vw, 72px);
    padding-block: var(--space-4);
    border-top: 1px solid var(--c-line);
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-faint);
}

.collect__footer img {
    width: 20px;
    height: auto;
    opacity: 0.7;
}

@media (max-width: 760px) {
    .collect__inner {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        gap: 0;
        text-align: center;
    }

    .collect__copy {
        display: contents;
    }

    .collect__eyebrow,
    .collect__title,
    .collect__text {
        order: 0;
    }

    .collect__stage {
        order: 1;
        margin-top: var(--space-5);
        padding: 0;
    }

    .collect__facts {
        order: 2;
        max-width: 360px;
        margin: var(--space-5) 0 var(--space-4);
        text-align: left;
    }

    .collect__actions {
        order: 3;
        justify-content: center;
        text-align: center;
    }

    .collect__pitch {
        left: 50%;
        top: 52%;
    }

    .collect__number {
        right: -10%;
        bottom: auto;
        top: 4%;
        font-size: 16rem;
    }

    .collect__footer {
        justify-content: center;
    }
}

@media (max-width: 400px) {
    .collect__stage :deep(.card--export) {
        --w: 300px;
    }
}
</style>
