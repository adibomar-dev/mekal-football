<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const emit = defineEmits<{ close: [] }>()

interface Club {
    id: string
    name: string
    short: string
    primary: string
    secondary: string
    ink: string
}

// Drop an official crest at src/assets/clubs/<id>.(svg|png|webp) to replace the generic shield for that club.
const CRESTS = import.meta.glob<string>('@/assets/clubs/*.{svg,png,webp}', { eager: true, import: 'default' })
const crestFor = (id: string) => Object.entries(CRESTS).find(([path]) => path.split('/').pop()?.split('.')[0] === id)?.[1] ?? null

const CLUBS: Club[] = [
    { id: 'real-madrid', name: 'Real Madrid', short: 'RMA', primary: '#f4f4f4', secondary: '#c9a227', ink: '#1b2a6b' },
    { id: 'barcelona', name: 'Barcelona', short: 'BAR', primary: '#a50044', secondary: '#004d98', ink: '#ffcd00' },
    { id: 'manchester-united', name: 'Manchester United', short: 'MUN', primary: '#da291c', secondary: '#111111', ink: '#fbe122' },
    { id: 'liverpool', name: 'Liverpool', short: 'LIV', primary: '#c8102e', secondary: '#00a398', ink: '#f6eb61' },
    { id: 'bayern', name: 'Bayern München', short: 'FCB', primary: '#dc052d', secondary: '#0066b2', ink: '#ffffff' },
    { id: 'juventus', name: 'Juventus', short: 'JUV', primary: '#111111', secondary: '#f4f4f4', ink: '#f4f4f4' },
    { id: 'psg', name: 'Paris Saint-Germain', short: 'PSG', primary: '#004170', secondary: '#da291c', ink: '#ffffff' },
    { id: 'jdt', name: "Johor Darul Ta'zim", short: 'JDT', primary: '#e30613', secondary: '#003da5', ink: '#ffd200' }
]

const clubs = CLUBS.map((club) => ({ ...club, crest: crestFor(club.id) }))

const panel = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null

const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') emit('close')
}

onMounted(() => {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.documentElement.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeydown)
    nextTick(() => panel.value?.focus({ preventScroll: true }))
})

onBeforeUnmount(() => {
    document.documentElement.style.overflow = ''
    document.removeEventListener('keydown', onKeydown)
    returnFocus?.focus({ preventScroll: true })
})
</script>

<template>
    <div class="soon" @click.self="emit('close')">
        <div ref="panel" class="soon__panel" role="dialog" aria-modal="true" aria-labelledby="soon-title" aria-describedby="soon-desc" tabindex="-1">
            <span class="soon__lights soon__lights--left" aria-hidden="true" />
            <span class="soon__lights soon__lights--right" aria-hidden="true" />

            <button class="soon__close" type="button" aria-label="Close" @click="emit('close')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>

            <p class="soon__eyebrow">Coming soon</p>
            <h2 id="soon-title" class="soon__title">Your XI will soon <em>take the pitch</em></h2>
            <p id="soon-desc" class="soon__desc">Match day is on its way. Soon you'll be able to test your squad against some of the biggest clubs in football.</p>

            <ul class="soon__clubs" aria-label="Upcoming opponents">
                <li v-for="club in clubs" :key="club.id" class="soon__club">
                    <img v-if="club.crest" class="soon__crest" :src="club.crest" alt="" width="60" height="64" loading="lazy" decoding="async" />
                    <svg v-else class="soon__crest" viewBox="0 0 40 46" aria-hidden="true">
                        <path d="M20 2l17 5v15c0 12-8 19-17 22C11 41 3 34 3 22V7z" :fill="club.primary" :stroke="club.secondary" stroke-width="2.5" stroke-linejoin="round" />
                        <path d="M3 27h34" :stroke="club.secondary" stroke-width="2" opacity="0.6" />
                        <text x="20" y="22" text-anchor="middle" :fill="club.ink">{{ club.short }}</text>
                    </svg>
                    <span class="soon__club-name">{{ club.name }}</span>
                </li>
            </ul>

            <button class="soon__cta" type="button" @click="emit('close')"><span>Start match day soon</span></button>
        </div>
    </div>
</template>

<style scoped>
.soon {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: grid;
    place-items: center;
    padding: var(--space-4);
    background: rgb(5 6 8 / 0.72);
}

.soon__panel {
    position: relative;
    isolation: isolate;
    display: grid;
    justify-items: center;
    gap: var(--space-3);
    width: min(100%, 880px);
    max-height: calc(100svh - 32px);
    overflow: hidden auto;
    padding: var(--space-6) var(--space-6) var(--space-7);
    border: 1px solid rgb(245 163 11 / 0.7);
    border-radius: var(--radius-lg);
    background:
        radial-gradient(60% 45% at 12% 0%, rgb(255 236 200 / 0.14), transparent 70%),
        radial-gradient(60% 45% at 88% 0%, rgb(255 236 200 / 0.14), transparent 70%),
        linear-gradient(180deg, #0c1220 0%, #0a0f18 55%, #08120d 100%);
    text-align: center;
    box-shadow: 0 30px 80px rgb(0 0 0 / 0.6);
}

.soon__panel:focus {
    outline: none;
}

/* Pitch: faint mowing stripes and the halfway line fading in at the bottom */
.soon__panel::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    z-index: -1;
    height: 34%;
    background:
        linear-gradient(90deg, transparent calc(50% - 1px), rgb(248 250 252 / 0.12) calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px)),
        repeating-linear-gradient(90deg, rgb(34 120 64 / 0.28) 0 64px, rgb(26 100 52 / 0.28) 64px 128px);
    mask-image: linear-gradient(to bottom, transparent, #000 75%);
    pointer-events: none;
}

/* Floodlight rigs in the top corners */
.soon__lights {
    position: absolute;
    top: 24px;
    z-index: -1;
    width: 150px;
    height: 12px;
    background: radial-gradient(circle, rgb(255 246 225 / 0.95) 0 1.6px, rgb(255 220 160 / 0.3) 2.4px, transparent 4px) 0 0 / 12px 6px;
    filter: drop-shadow(0 0 6px rgb(255 214 140 / 0.6));
    pointer-events: none;
}

.soon__lights--left {
    left: 8px;
    transform: rotate(18deg);
}

.soon__lights--right {
    right: 8px;
    transform: rotate(-18deg);
}

.soon__close {
    position: absolute;
    top: var(--space-3);
    right: var(--space-3);
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text);
    cursor: pointer;
}

.soon__close:hover {
    background: rgb(248 250 252 / 0.08);
}

.soon__close:focus-visible,
.soon__cta:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.soon__close svg {
    width: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
}

.soon__eyebrow {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fs-small);
    font-weight: 750;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-accent);
}

.soon__eyebrow::before,
.soon__eyebrow::after {
    content: '';
    width: 48px;
    height: 1px;
    background: currentColor;
}

.soon__title {
    font-size: clamp(1.75rem, 1.2rem + 2.2vw, 2.625rem);
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    line-height: var(--lh-heading);
    letter-spacing: var(--tracking-display);
    text-wrap: balance;
}

.soon__title em {
    font-style: italic;
    color: var(--c-accent);
}

.soon__desc {
    max-width: 48ch;
    font-size: var(--fs-body);
    color: rgb(248 250 252 / 0.8);
}

.soon__clubs {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-5) var(--space-4);
    width: min(100%, 680px);
    margin: var(--space-4) 0 var(--space-5);
    padding: 0;
    list-style: none;
}

.soon__club {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    min-width: 0;
}

.soon__crest {
    width: 60px;
    height: 64px;
    object-fit: contain;
    filter: drop-shadow(0 6px 10px rgb(0 0 0 / 0.45));
}

.soon__crest text {
    font-family: var(--font-family);
    font-size: 10px;
    font-stretch: 75%;
    font-weight: 900;
}

.soon__club-name {
    max-width: 100%;
    font-size: var(--fs-body);
    font-weight: 650;
    line-height: 1.25;
    color: var(--c-text);
}

.soon__cta {
    min-width: min(100%, 380px);
    padding: 14px 40px;
    border: 0;
    border-radius: var(--radius-sm);
    background: linear-gradient(180deg, #ffb52e, var(--c-accent));
    box-shadow: 8px 0 0 -2px rgb(245 163 11 / 0.45), 0 10px 24px rgb(245 163 11 / 0.2);
    color: var(--c-on-accent);
    font: inherit;
    font-size: 1.25rem;
    font-weight: 800;
    cursor: pointer;
    transform: skewX(-12deg);
    transition: filter var(--dur-fast), transform var(--dur-fast);
}

.soon__cta span {
    display: block;
    transform: skewX(12deg);
}

.soon__cta:hover {
    filter: brightness(1.06);
}

.soon__cta:active {
    transform: skewX(-12deg) translateY(1px);
}

@media (max-width: 600px) {
    .soon__panel {
        padding: var(--space-6) var(--space-4) var(--space-5);
    }

    .soon__lights {
        width: 90px;
    }

    .soon__eyebrow::before,
    .soon__eyebrow::after {
        width: 24px;
    }

    .soon__clubs {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-4) var(--space-3);
    }

    .soon__crest {
        width: 48px;
        height: 52px;
    }

    .soon__club-name {
        font-size: var(--fs-small);
    }

    .soon__cta {
        min-width: 0;
        width: 100%;
        font-size: 1.0625rem;
    }
}

@media (prefers-reduced-motion: reduce) {
    .soon__cta {
        transition: none;
    }
}
</style>
