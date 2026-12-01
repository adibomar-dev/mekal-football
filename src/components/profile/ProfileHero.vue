<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gsap } from 'gsap'
import PlaystyleChips from '@/components/player/PlaystyleChips.vue'
import StateFlag from '@/components/player/StateFlag.vue'
import { POSITION_NAMES, type Player } from '@/types/player'
import crest from '@/assets/mekal-crest.png'
import placeholder from '@/assets/cards/player-placeholder.webp'

const props = defineProps<{ player: Player }>()

const root = ref<HTMLElement | null>(null)
const portraitFailed = ref(false)
let context: gsap.Context | undefined

const FEET = { left: 'Left foot', right: 'Right foot', both: 'Both feet' } as const

const portrait = computed(() => (!portraitFailed.value && props.player.avatarUrl) || placeholder)
const nameWords = computed(() => props.player.name.split(/\s+/))
const longestWord = computed(() => Math.max(...nameWords.value.map((word) => word.length), 5))

watch(() => props.player.avatarUrl, () => (portraitFailed.value = false))

onMounted(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    context = gsap.context(() => {
        gsap.timeline({ defaults: { ease: 'power3.out' } })
            .from('.hero__number', { xPercent: 6, opacity: 0, duration: 1.1 }, 0)
            .from('.hero__shard', { xPercent: -30, opacity: 0, duration: 1, stagger: 0.08 }, 0)
            .from('.hero__portrait', { y: 36, opacity: 0, duration: 0.9 }, 0.1)
            .from('[data-hero-item]', { y: 14, opacity: 0, duration: 0.6, stagger: 0.05 }, 0.05)
    }, root.value ?? undefined)
})

onBeforeUnmount(() => context?.revert())
</script>

<template>
    <section ref="root" class="hero" :aria-label="player.name">
        <div class="hero__inner container">
            <div class="hero__stage">
                <RouterLink to="/squad" class="hero__back">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
                    Squad
                </RouterLink>

                <div class="hero__art" aria-hidden="true">
                    <img class="hero__crest" :src="crest" alt="" width="437" height="457" />
                    <span class="hero__shard hero__shard--wide" />
                    <span class="hero__shard hero__shard--thin" />
                    <span v-if="player.shirtNumber" class="hero__number num">{{ player.shirtNumber }}</span>
                </div>

                <div class="hero__figure">
                    <img
                        class="hero__portrait"
                        :class="{ 'is-placeholder': portrait === placeholder }"
                        :src="portrait"
                        :alt="`Portrait of ${player.name}`"
                        fetchpriority="high"
                        decoding="async"
                        @error="portraitFailed = true"
                    />
                </div>

                <div class="hero__rating" data-hero-item>
                    <span class="hero__ovr num">{{ player.overall }}</span>
                    <span class="hero__rating-meta">
                        <span class="hero__pos">{{ player.position }}</span>
                        <span class="hero__ovr-label">Overall</span>
                    </span>
                </div>

                <div class="hero__identity">
                    <p class="hero__eyebrow" data-hero-item>
                        Mekalista<template v-if="player.shirtNumber"> <span aria-hidden="true">·</span> #{{ player.shirtNumber }}</template>
                    </p>
                    <h1 class="hero__name" :style="{ '--word-chars': longestWord }" data-hero-item>
                        <span v-for="(word, index) in nameWords" :key="index">{{ word }}</span>
                    </h1>
                    <p v-if="player.nickname" class="hero__nickname" data-hero-item>“{{ player.nickname }}”</p>
                    <ul class="hero__meta" data-hero-item>
                        <li>{{ POSITION_NAMES[player.position] }}</li>
                        <li v-if="player.stateOfOrigin"><StateFlag :id="player.stateOfOrigin" :height="12" show-name /></li>
                        <li>{{ FEET[player.preferredFoot] }}</li>
                    </ul>
                    <div v-if="player.traits.length" class="hero__chips" data-hero-item>
                        <PlaystyleChips :traits="player.traits" :size="36" />
                    </div>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.hero {
    position: relative;
    overflow: clip;
    margin-top: -64px;
    padding-top: 64px;
    isolation: isolate;
    background: linear-gradient(to bottom, var(--c-canvas), var(--c-surface-sunken) 70%, var(--c-canvas));
}

.hero::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--c-line-strong) 30%, var(--c-line-strong) 70%, transparent);
}

.hero__inner {
    position: relative;
}

.hero__back {
    position: absolute;
    top: var(--space-4);
    left: 0;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 32px;
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
    transition: color var(--dur-fast);
}

.hero__back:hover {
    color: var(--c-text);
}

.hero__back svg {
    width: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.hero__stage {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: 1fr auto auto 1fr;
    grid-template-areas:
        '. figure'
        'rating figure'
        'identity figure'
        '. figure';
    column-gap: var(--space-6);
    height: clamp(500px, calc(100svh - 130px), 640px);
}

.hero__art {
    position: absolute;
    inset: 0 calc(var(--gutter) * -1);
    z-index: -1;
    overflow: clip;
    pointer-events: none;
}

.hero__crest {
    position: absolute;
    left: -4%;
    top: 50%;
    width: min(64vh, 520px);
    height: auto;
    translate: 0 -50%;
    opacity: 0.035;
    filter: grayscale(1);
}

.hero__shard {
    position: absolute;
    top: -20%;
    height: 150%;
    transform: rotate(24deg);
    transform-origin: top left;
}

.hero__shard--wide {
    left: 58%;
    width: 22%;
    background: linear-gradient(180deg, rgb(245 163 11 / 0.14), rgb(245 163 11 / 0.02) 75%, transparent);
}

.hero__shard--thin {
    left: 84%;
    width: 3px;
    background: linear-gradient(180deg, rgb(245 163 11 / 0.55), transparent 80%);
}

.hero__number {
    position: absolute;
    right: 12%;
    bottom: -6%;
    font-size: clamp(16rem, 6rem + 22vw, 30rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.8;
    letter-spacing: -0.04em;
    color: rgb(245 163 11 / 0.05);
    -webkit-text-stroke: 1.5px rgb(245 163 11 / 0.32);
    user-select: none;
}

.hero__figure {
    grid-area: figure;
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    min-height: 0;
    pointer-events: none;
}

.hero__portrait {
    width: auto;
    height: 100%;
    max-width: 100%;
    object-fit: contain;
    object-position: bottom center;
    mask-image: linear-gradient(to bottom, #000 72%, transparent 99%);
}

.hero__portrait.is-placeholder {
    height: 90%;
}

.hero__rating {
    grid-area: rating;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
}

.hero__ovr {
    font-size: clamp(3.5rem, 2.6rem + 2vw, 4.5rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.8;
    color: var(--c-accent);
}

.hero__rating-meta {
    display: grid;
    gap: 4px;
    padding-left: var(--space-3);
    border-left: 2px solid var(--c-accent);
}

.hero__pos {
    font-size: 1.375rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.9;
    letter-spacing: 0.02em;
}

.hero__ovr-label {
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.hero__identity {
    grid-area: identity;
    position: relative;
    z-index: 2;
    display: grid;
    justify-items: start;
    gap: var(--space-2);
}

.hero__eyebrow {
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-accent);
}

.hero__name {
    display: grid;
    font-size: min(clamp(3.5rem, 1.75rem + 4.4vw, 7rem), calc(96vw / var(--word-chars)));
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.86;
    letter-spacing: -0.01em;
    text-transform: uppercase;
}

.hero__nickname {
    font-size: 1.125rem;
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--c-accent);
}

.hero__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--c-text-muted);
}

.hero__meta :deep(.flag__name) {
    font-size: var(--fs-small);
    color: var(--c-text);
}

.hero__meta li + li::before {
    content: '';
    display: inline-block;
    width: 3px;
    height: 3px;
    margin: 0 var(--space-3) 3px;
    border-radius: 50%;
    background: var(--c-text-faint);
    vertical-align: middle;
}

.hero__chips {
    margin: var(--space-3) 0 0 -5px;
}

@media (max-width: 760px) {
    .hero__stage {
        display: block;
        height: clamp(520px, calc(100svh - 72px), 720px);
    }

    .hero__art {
        inset: 0 calc(var(--gutter) * -1);
    }

    .hero__crest {
        left: 50%;
        top: 38%;
        width: 105vw;
        translate: -50% -50%;
    }

    .hero__shard--wide {
        left: 46%;
        width: 34%;
    }

    .hero__shard--thin {
        left: 88%;
    }

    .hero__number {
        right: -4%;
        top: 2%;
        bottom: auto;
        font-size: clamp(13rem, 64vw, 18rem);
    }

    .hero__figure {
        position: absolute;
        inset: 0 calc(var(--gutter) * -1) 0;
    }

    .hero__portrait {
        height: 90%;
        mask-image: linear-gradient(to bottom, #000 52%, transparent 86%);
    }

    .hero__back {
        top: var(--space-2);
    }

    .hero__rating {
        position: absolute;
        top: 52px;
        left: 0;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-2);
    }

    .hero__rating-meta {
        padding: 6px 0 0;
        border-left: 0;
        border-top: 2px solid var(--c-accent);
    }

    .hero__identity {
        position: absolute;
        left: 0;
        right: 0;
        bottom: var(--space-4);
        gap: 6px;
    }

    .hero__identity::before {
        content: '';
        position: absolute;
        inset: -72px calc(var(--gutter) * -1) calc(var(--space-4) * -1);
        z-index: -1;
        background: linear-gradient(to bottom, transparent, rgb(9 11 14 / 0.82) 45%, var(--c-canvas));
        pointer-events: none;
    }

    .hero__name {
        font-size: min(3.75rem, calc(118vw / var(--word-chars)));
    }

    .hero__meta {
        margin-top: 2px;
    }

    .hero__chips {
        margin-top: var(--space-2);
    }
}
</style>
