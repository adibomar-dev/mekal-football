<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { vReveal } from '@/directives/reveal'
import { useScrollParallax } from '@/composables/useScrollParallax'
import kitaVsKita from '@/assets/culture/kita-v-kita.webp'
import bajuMelayu from '@/assets/culture/baju-melayu.webp'
import fun from '@/assets/culture/fun.webp'

const stories = {
    kita: { title: 'Kita vs Kita', line: 'Friends before kickoff. Rivals until the whistle.', image: { src: kitaVsKita, width: 840, height: 1050, focus: '50% 24%', alt: 'Mekal FC players in home and away kits posing together for a Kita vs Kita match poster' } },
    chaos: { title: 'Expect chaos', line: 'Baju Melayu, kain pelikat, and questionable football. Never a normal matchday.', image: { src: bajuMelayu, width: 566, height: 377, focus: '58% 35%', alt: 'Two players in baju and kain pelikat celebrating on a rainy pitch' } },
    vibe: { title: 'Made for the vibe', line: 'Came for football. Stayed for the people.', image: { src: fun, width: 960, height: 639, focus: '50% 45%', alt: 'A player kneeling to celebrate a goal as two teammates run over' } }
}

gsap.registerPlugin(ScrollTrigger)

const PLAYER_COUNT = 100

const root = ref<HTMLElement | null>(null)
const counter = ref<HTMLElement | null>(null)
const counterValue = ref<HTMLElement | null>(null)
const tactic = ref<SVGSVGElement | null>(null)

let media: gsap.MatchMedia | undefined

const animateCounter = () => {
    if (!counter.value || !counterValue.value) return
    const output = counterValue.value
    const state = { value: 0 }
    output.textContent = '0'
    gsap.to(state, {
        value: PLAYER_COUNT,
        duration: 1.8,
        ease: 'power3.out',
        scrollTrigger: { trigger: counter.value, start: 'top 80%', once: true },
        onUpdate: () => {
            output.textContent = String(Math.round(state.value))
        }
    })
}

const animateTactic = () => {
    if (!tactic.value) return
    const q = gsap.utils.selector(tactic.value)
    gsap.timeline({ scrollTrigger: { trigger: tactic.value, start: 'top 85%', once: true } })
        .fromTo(q('.culture__tactic-x'), { autoAlpha: 0, scale: 0.4, transformOrigin: '50% 50%' }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: 'back.out(2)' })
        .addLabel('trail', '-=0.1')
        .fromTo(q('.culture__tactic-mask'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.2, ease: 'power2.inOut' }, 'trail')
        .fromTo(q('.culture__tactic-o'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: 'power1.out' }, 'trail+=0.5')
        .fromTo(q('.culture__tactic-head'), { autoAlpha: 0, scale: 0.5, transformOrigin: '50% 50%' }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, 'trail+=1.15')
}

onMounted(() => {
    media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
        animateCounter()
        animateTactic()
    })
})

onBeforeUnmount(() => media?.revert())

useScrollParallax(root)
</script>

<template>
    <section ref="root" class="culture" aria-labelledby="culture-title">
        <div class="culture__grain" aria-hidden="true" />

        <div class="container culture__inner">
            <header class="culture__opening">
                <p v-reveal data-reveal="lift" class="culture__kicker">The Mekal DNA — Est. 2021</p>
                <h2 id="culture-title" class="culture__headline">
                    <span class="culture__line"><span v-reveal="60" data-reveal="line">More than</span></span>
                    <span class="culture__line"><span v-reveal="180" data-reveal="line" class="accent">90 minutes.</span></span>
                </h2>
                <div class="culture__dek-row">
                    <p v-reveal="320" data-reveal="lift" class="culture__dek">Started with a few mates in 2021. Now over 100 of us, still playing football for nothing but fun.</p>
                    <svg ref="tactic" class="culture__tactic" viewBox="0 0 200 120" fill="none" aria-hidden="true">
                        <defs>
                            <mask id="culture-tactic-run" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="120">
                                <path class="culture__tactic-mask" d="M24 20c40 6 70 30 96 58s46 30 66 26" pathLength="1" />
                            </mask>
                        </defs>
                        <path class="culture__tactic-x" d="M6 8l10 10M16 8L6 18" />
                        <path class="culture__tactic-run" d="M24 20c40 6 70 30 96 58s46 30 66 26" mask="url(#culture-tactic-run)" />
                        <circle class="culture__tactic-o" cx="64" cy="98" r="6" />
                        <path class="culture__tactic-head" d="M178 96l10 8-12 4" />
                    </svg>
                </div>
            </header>

            <figure class="culture__story culture__story--lead">
                <div v-reveal="120" data-reveal="clip" class="culture__media">
                    <img :src="stories.kita.image.src" :alt="stories.kita.image.alt" :width="stories.kita.image.width" :height="stories.kita.image.height" :style="{ objectPosition: stories.kita.image.focus }" data-parallax="36" loading="lazy" decoding="async" />
                </div>
                <figcaption v-reveal="200" data-reveal="lift" class="culture__caption">
                    <span class="culture__caption-title">{{ stories.kita.title }}<span class="accent">.</span></span>
                    <span class="culture__caption-line">{{ stories.kita.line }}</span>
                </figcaption>
            </figure>

            <div ref="counter" v-reveal data-reveal="lift" class="culture__count">
                <svg class="culture__pitch" viewBox="0 0 400 400" fill="none" aria-hidden="true">
                    <circle cx="200" cy="200" r="150" />
                    <circle cx="200" cy="200" r="3" />
                    <line x1="200" y1="0" x2="200" y2="400" />
                </svg>
                <p class="culture__count-num num">
                    <span class="sr-only">{{ PLAYER_COUNT }}+</span>
                    <span class="culture__count-digits" aria-hidden="true">
                        <span class="culture__count-ghost">{{ PLAYER_COUNT }}</span>
                        <span ref="counterValue" class="culture__count-value">{{ PLAYER_COUNT }}</span>
                    </span>
                    <span class="accent" aria-hidden="true">+</span>
                </p>
                <p class="culture__count-label">Players.<br />One family.</p>
            </div>

            <figure class="culture__story culture__story--chaos">
                <div v-reveal data-reveal="clip" class="culture__media">
                    <img :src="stories.chaos.image.src" :alt="stories.chaos.image.alt" :width="stories.chaos.image.width" :height="stories.chaos.image.height" :style="{ objectPosition: stories.chaos.image.focus }" data-parallax="20" loading="lazy" decoding="async" />
                </div>
                <figcaption v-reveal="120" data-reveal="lift" class="culture__caption">
                    <span class="culture__caption-title">{{ stories.chaos.title }}<span class="accent">.</span></span>
                    <span class="culture__caption-line">{{ stories.chaos.line }}</span>
                </figcaption>
            </figure>

            <figure class="culture__story culture__story--vibe">
                <div v-reveal="80" data-reveal="clip" class="culture__media">
                    <img :src="stories.vibe.image.src" :alt="stories.vibe.image.alt" :width="stories.vibe.image.width" :height="stories.vibe.image.height" :style="{ objectPosition: stories.vibe.image.focus }" data-parallax="28" loading="lazy" decoding="async" />
                </div>
                <figcaption class="culture__caption culture__caption--straddle">
                    <span v-reveal="260" data-reveal="lift" class="culture__caption-title">{{ stories.vibe.title }}<span class="accent">.</span></span>
                    <span v-reveal="360" data-reveal="lift" class="culture__caption-line">{{ stories.vibe.line }}</span>
                </figcaption>
            </figure>

            <p class="culture__statement">
                <span class="culture__line"><span v-reveal data-reveal="line">Serious about football.</span></span>
                <span class="culture__line"><span v-reveal="140" data-reveal="line" class="accent">Not ourselves.</span></span>
            </p>
        </div>
    </section>
</template>

<style scoped>
.culture {
    --radius: 2px;
    --c-support: color-mix(in srgb, var(--c-text) 68%, var(--c-text-muted));
    --fs-story: var(--fs-h2);
    --fs-story-lead: calc(var(--fs-h2) * 1.2);
    --rhythm: calc(var(--space-9) * 0.82);

    position: relative;
    isolation: isolate;
    padding-block: 0 var(--space-8);
    overflow: hidden;
}

.culture__grain {
    position: absolute;
    inset: 0;
    z-index: 5;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
    opacity: 0.07;
    mix-blend-mode: overlay;
    mask-image: linear-gradient(to bottom, transparent, #000 220px, #000 calc(100% - 220px), transparent);
    pointer-events: none;
}

.culture__inner {
    position: relative;
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    column-gap: var(--space-5);
}

.culture__opening {
    grid-column: 1 / 10;
    grid-row: 1;
    z-index: 2;
    display: grid;
    gap: var(--space-5);
    align-content: start;
    pointer-events: none;
}

.culture__kicker {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--c-accent);
}

.culture__kicker::before {
    content: '';
    width: 40px;
    height: 1px;
    background: currentColor;
}

.culture__headline {
    display: grid;
    font-size: calc(var(--fs-display) * 1.15);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.86;
    letter-spacing: -0.02em;
    text-transform: uppercase;
}

.culture__line {
    display: block;
    overflow: hidden;
    padding-block: 0.04em;
}

.culture__line > span {
    display: block;
}

.culture__dek-row {
    display: flex;
    align-items: flex-start;
    gap: var(--space-5);
    margin-top: var(--space-2);
}

.culture__dek {
    max-width: 32ch;
    font-size: var(--fs-lead);
    line-height: 1.5;
    color: var(--c-support);
}

.culture__tactic {
    flex: none;
    width: 150px;
    margin-top: var(--space-3);
    stroke: var(--c-accent);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.75;
}

.culture__tactic-run {
    stroke-dasharray: 4 6;
}

.culture__tactic-mask {
    fill: none;
    stroke: #fff;
    stroke-width: 10;
    stroke-dasharray: 1 1;
    stroke-dashoffset: 0;
}

.culture__story {
    position: relative;
    margin: 0;
}

.culture__media {
    position: relative;
    overflow: hidden;
    border-radius: var(--radius);
    background: var(--c-surface);
}

.culture__media img {
    position: absolute;
    left: 0;
    top: -10%;
    width: 100%;
    height: 120%;
    object-fit: cover;
    scale: 1;
    transition: scale 1400ms var(--ease-out);
}

.culture__media.reveal:not(.is-revealed) img {
    scale: 1.12;
}

.culture__media:hover img {
    scale: 1.04;
}

.culture__caption {
    display: grid;
    gap: var(--space-1);
    margin-top: var(--space-4);
}

.culture__caption-title {
    font-size: var(--fs-story);
    font-stretch: 64%;
    font-weight: 900;
    line-height: 0.92;
    text-transform: uppercase;
}

.culture__caption-line {
    max-width: 36ch;
    font-size: var(--fs-body);
    line-height: 1.5;
    color: var(--c-support);
}

.culture__story--lead {
    grid-column: 7 / 13;
    grid-row: 1 / 3;
    margin-top: clamp(88px, 10.5vw, 168px);
}

.culture__story--lead .culture__media {
    aspect-ratio: 4 / 5;
}

.culture__story--lead .culture__caption-title,
.culture__story--vibe .culture__caption-title {
    font-size: var(--fs-story-lead);
}

.culture__story--lead .culture__caption {
    grid-template-columns: auto 1fr;
    align-items: end;
    column-gap: var(--space-5);
}

.culture__count {
    position: relative;
    grid-column: 1 / 6;
    grid-row: 2;
    align-self: end;
    display: flex;
    align-items: flex-end;
    gap: var(--space-4);
    padding-bottom: var(--space-6);
}

.culture__pitch {
    position: absolute;
    left: -18%;
    bottom: -10%;
    z-index: -1;
    width: 130%;
    stroke: rgb(248 250 252 / 0.07);
    stroke-width: 1;
}

.culture__count-num {
    display: flex;
    align-items: baseline;
    font-size: clamp(5rem, calc(var(--fs-display) * 1.6), 9.5rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.78;
    letter-spacing: -0.03em;
}

.culture__count-digits {
    display: inline-grid;
    text-align: right;
}

.culture__count-digits > span {
    grid-area: 1 / 1;
}

.culture__count-ghost {
    visibility: hidden;
}

.culture__count-label {
    padding-bottom: 0.4em;
    font-size: var(--fs-h3);
    font-stretch: 68%;
    font-weight: var(--font-display-weight);
    line-height: 1;
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.culture__story--chaos {
    grid-column: 1 / 6;
    grid-row: 3;
    margin-top: var(--rhythm);
}

.culture__story--chaos .culture__media {
    aspect-ratio: 3 / 2;
}

.culture__story--chaos .culture__caption {
    padding-left: 12%;
}

.culture__story--vibe {
    grid-column: 6 / 13;
    grid-row: 3;
    margin-top: calc(var(--rhythm) + 150px);
}

.culture__story--vibe .culture__media {
    aspect-ratio: 16 / 10;
}

.culture__caption--straddle {
    position: relative;
    z-index: 1;
    margin-top: calc(var(--fs-story-lead) * -0.55);
    padding-left: var(--space-5);
}

.culture__caption--straddle .culture__caption-line {
    margin-top: var(--space-1);
}

.culture__statement {
    grid-column: 2 / 13;
    grid-row: 4;
    display: grid;
    justify-items: end;
    margin-top: var(--rhythm);
    padding-top: var(--space-5);
    border-top: 1px solid var(--c-line);
    font-size: var(--fs-display);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.9;
    letter-spacing: -0.01em;
    text-align: right;
    text-transform: uppercase;
}

@media (max-width: 1100px) {
    .culture__tactic {
        display: none;
    }
}

@media (max-width: 899px) {
    .culture {
        padding-block: 0 var(--space-7);
    }

    .culture__inner {
        display: flex;
        flex-direction: column;
    }

    .culture__opening {
        gap: var(--space-4);
    }

    .culture {
        --rhythm: calc(var(--space-8) * 0.82);
    }

    .culture__headline {
        font-size: clamp(3.25rem, 1rem + 11vw, 5.5rem);
    }

    .culture__dek {
        font-size: 1rem;
    }

    .culture__story--lead {
        margin: var(--space-6) calc(var(--gutter) * -1) 0;
    }

    .culture__story--lead .culture__media {
        border-radius: 0;
    }

    .culture__story--lead .culture__caption {
        grid-template-columns: 1fr;
        padding-inline: var(--gutter);
    }

    .culture__count {
        align-self: flex-start;
        margin-top: var(--rhythm);
        padding-bottom: 0;
    }

    .culture__pitch {
        left: -30%;
        bottom: -40%;
        width: 120%;
    }

    .culture__story--chaos {
        align-self: flex-end;
        width: 84%;
        margin-top: var(--rhythm);
    }

    .culture__story--chaos .culture__media {
        aspect-ratio: 4 / 3;
    }

    .culture__story--chaos .culture__caption {
        padding-left: 0;
    }

    .culture__story--vibe {
        margin: var(--rhythm) calc(var(--gutter) * -1) 0;
    }

    .culture__story--vibe .culture__media {
        aspect-ratio: 4 / 5;
        border-radius: 0;
    }

    .culture__caption--straddle {
        margin-top: calc(var(--fs-story-lead) * -0.45);
        padding-inline: var(--gutter);
    }

    .culture__statement {
        justify-items: start;
        margin-top: var(--rhythm);
        font-size: clamp(2.5rem, 1rem + 7vw, 3.5rem);
        text-align: left;
    }
}

</style>
