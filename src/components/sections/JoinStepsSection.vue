<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import type { Player } from '@/types/player'
import { revealStart } from '@/utils/scrollViewport'

gsap.registerPlugin(ScrollTrigger)

const steps = [
    { number: '01', title: 'Show up', body: 'Bring your boots, bring your banter. Join us for a game.', x: 2, y: 8 },
    { number: '02', title: 'Put in the minutes', body: 'Three full sessions. Let your football do the talking.', x: 24, y: 32 },
    { number: '03', title: 'Get camera ready', body: 'Get your official Mekal portrait. Looking like a pro is optional.', x: 6, y: 58 },
    { number: '04', title: 'Mekalista unlocked', body: 'Your name. Your ratings. Your very own player card. Good luck defending those stats.', x: 30, y: 82 }
]

const ROUTE_SEGMENTS = ['M20 80', 'C20 230 130 330 240 320', 'C240 470 70 460 60 580', 'C40 760 190 830 300 820', 'C300 640 560 520 680 500']
const ROUTE_PATH = ROUTE_SEGMENTS.join(' ')

const lockedCard: Player = {
    id: 'mekalista-preview',
    slug: 'mekalista-preview',
    name: 'Your name',
    nickname: null,
    shirtNumber: null,
    position: 'CM',
    positionGroup: 'MID',
    nationality: 'MY',
    avatarUrl: null,
    attributes: { pac: 0, sho: 0, pas: 0, dri: 0, def: 0, phy: 0 },
    overall: 0,
    rarity: 'gold',
    preferredFoot: 'right',
    playstyle: null,
    traits: [],
    stateOfOrigin: null,
    profile: { fullName: null, secondaryPositions: [], heightCm: null, joinedYear: null, favouriteClub: null, favouritePlayer: null, quote: null },
    milestones: { apps: 0, goals: 0, assists: 0, motm: 0 },
    status: 'pending'
}

const maskId = `road-route-${useId()}`
const board = ref<HTMLElement | null>(null)
const card = ref<InstanceType<typeof PlayerCard> | null>(null)

const MOTION = {
    desktop: { rise: 16, duration: 0.45, stagger: 0.06, cardRise: 24, cardScale: 0.96, shine: 0.9, force3D: 'auto' as const },
    mobile: { rise: 12, duration: 0.35, stagger: 0.05, cardRise: 16, cardScale: 1, shine: 0.7, force3D: false }
}

let media: gsap.MatchMedia | undefined
let layoutObserver: ResizeObserver | undefined
let refreshTimer: ReturnType<typeof setTimeout> | undefined
let lastHeight = 0

const routeOffsets = (svg: SVGSVGElement) => {
    const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    svg.appendChild(probe)
    const lengths = ROUTE_SEGMENTS.map((_, index) => {
        if (index === 0) return 0
        probe.setAttribute('d', ROUTE_SEGMENTS.slice(0, index + 1).join(' '))
        return probe.getTotalLength()
    })
    probe.remove()
    const total = lengths[lengths.length - 1] || 1
    return lengths.map((length) => 1 - length / total)
}

const revealOnce = (targets: Element[], play: (batch: Element[]) => void) =>
    ScrollTrigger.batch(targets, { start: revealStart(), once: true, onEnter: play, onLeave: play })

const drawRoute = (root: HTMLElement) => {
    const svg = root.querySelector<SVGSVGElement>('.road__route')
    const mask = root.querySelector('.road__mask-path')
    const goal = root.querySelector('.road__goal')
    if (!svg || !mask || !goal) return
    const offsets = routeOffsets(svg)
    const marks = steps.map((step) => step.y / 100)
    const finish = Math.min(1, (marks[marks.length - 1] ?? 0.8) + 0.1)
    const timeline = gsap.timeline({ scrollTrigger: { trigger: root, start: revealStart('top'), end: revealStart('bottom'), scrub: 0.15 } })

    gsap.set(mask, { attr: { 'stroke-dashoffset': 1 } })
    gsap.set(goal, { autoAlpha: 0 })
    marks.slice(1).forEach((mark, index) => {
        const from = marks[index] ?? 0
        timeline.to(mask, { attr: { 'stroke-dashoffset': offsets[index + 1] ?? 0 }, duration: mark - from, ease: 'none' }, from)
    })
    timeline.to(mask, { attr: { 'stroke-dashoffset': 0 }, duration: finish - (marks[marks.length - 1] ?? 0), ease: 'none' }, marks[marks.length - 1])
    timeline.to(goal, { autoAlpha: 1, duration: 0.02 }, finish - 0.02)
    timeline.set({}, {}, 1)
}

const drawRail = (root: HTMLElement) => {
    const rail = root.querySelector('.road__rail')
    const timeline = root.querySelector('.road__timeline')
    if (!rail || !timeline) return
    gsap.fromTo(rail, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', ease: 'none', scrollTrigger: { trigger: timeline, start: revealStart('top'), end: revealStart('bottom'), scrub: 0.15 } })
}

const revealCard = (root: HTMLElement, motion: typeof MOTION.desktop | typeof MOTION.mobile, trigger: Element | null) => {
    const wrapper = root.querySelector('.road__card')
    const el = card.value?.el
    if (!wrapper || !el) return
    const timeline = gsap.timeline({ paused: true })
        .fromTo(wrapper, { autoAlpha: 0, y: motion.cardRise, scale: motion.cardScale }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: 'power2.out', force3D: motion.force3D })
        .fromTo(el, { '--holo-x': '-10%', '--holo-y': '20%', '--holo-intensity': 0 }, { '--holo-x': '55%', '--holo-y': '45%', '--holo-intensity': 0.9, duration: motion.shine / 2, ease: 'power1.in' })
        .to(el, { '--holo-x': '115%', '--holo-y': '70%', '--holo-intensity': 0, duration: motion.shine / 2, ease: 'power1.out' })
    gsap.set(wrapper, { autoAlpha: 0 })
    revealOnce([trigger ?? wrapper], () => timeline.play())
}

const animate = (vertical: boolean) => {
    const root = board.value
    if (!root) return
    const motion = vertical ? MOTION.mobile : MOTION.desktop
    const stepEls = gsap.utils.toArray<HTMLElement>('.road__step', root)

    gsap.set(stepEls, { autoAlpha: 0, y: motion.rise })
    revealOnce(stepEls, (batch) => gsap.to(batch, { autoAlpha: 1, y: 0, duration: motion.duration, ease: 'power2.out', stagger: motion.stagger, force3D: motion.force3D, overwrite: true }))

    if (vertical) drawRail(root)
    else drawRoute(root)

    revealCard(root, motion, vertical ? null : root.querySelector('.road__step--final'))
}

const scheduleRefresh = () => {
    const height = document.documentElement.scrollHeight
    if (height === lastHeight) return
    lastHeight = height
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => ScrollTrigger.refresh(), 150)
}

onMounted(() => {
    lastHeight = document.documentElement.scrollHeight
    media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference) and (min-width: 900px)', () => animate(false))
    media.add('(prefers-reduced-motion: no-preference) and (max-width: 899px)', () => animate(true))
    layoutObserver = new ResizeObserver(scheduleRefresh)
    layoutObserver.observe(document.body)
})

onBeforeUnmount(() => {
    layoutObserver?.disconnect()
    clearTimeout(refreshTimer)
    media?.revert()
})
</script>

<template>
    <section class="road" aria-labelledby="road-title">
        <svg class="road__pitch" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
            <line x1="1080" y1="0" x2="1080" y2="900" />
            <circle cx="1080" cy="520" r="230" />
            <circle cx="1080" cy="520" r="4" />
            <rect x="-2" y="300" width="170" height="440" />
            <rect x="-2" y="420" width="64" height="200" />
            <path d="M168 440a92 92 0 0 1 0 160" />
        </svg>

        <div class="container">
            <header class="road__intro">
                <p class="eyebrow">The road to Mekalista</p>
                <h2 id="road-title" class="h1 road__headline">
                    <span>Earn your place.</span>
                    <span class="accent">Own your card.</span>
                </h2>
                <p class="road__dek">No trials. No transfer fees. Just show up, play football and become part of the crew.</p>
            </header>

            <div ref="board" class="road__board">
                <svg class="road__route" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                        <mask :id="maskId" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000">
                            <path class="road__mask-path" :d="ROUTE_PATH" pathLength="1" />
                        </mask>
                    </defs>
                    <path class="road__path" :d="ROUTE_PATH" :mask="`url(#${maskId})`" />
                </svg>
                <div class="road__timeline">
                    <span class="road__rail" aria-hidden="true" />

                    <ol class="road__steps">
                        <li v-for="(step, index) in steps" :key="step.number" class="road__step" :class="{ 'road__step--final': index === steps.length - 1 }" :style="{ '--x': `${step.x}%`, '--y': `${step.y}%` }">
                            <span class="road__marker" aria-hidden="true" />
                            <span class="road__num num" aria-hidden="true">{{ step.number }}</span>
                            <div class="road__copy">
                                <h3 class="road__title">{{ step.title }}<span class="accent">.</span></h3>
                                <p class="road__body">{{ step.body }}</p>
                            </div>
                        </li>
                    </ol>
                </div>

                <span class="road__goal" aria-hidden="true" />

                <div class="road__card">
                    <p class="road__card-label">Your card is waiting</p>
                    <PlayerCard ref="card" :player="lockedCard" variant="export" locked :holo="false" />
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.road {
    position: relative;
    overflow: hidden;
    padding-block: var(--space-4) 0;
}

.road__pitch {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    stroke: rgb(248 250 252 / 0.05);
    stroke-width: 1.5;
    pointer-events: none;
}

.road__intro {
    position: relative;
    display: grid;
    gap: var(--space-3);
    max-width: 640px;
}

.road__headline span {
    display: block;
}

.road__dek {
    max-width: 44ch;
    font-size: var(--fs-lead);
    color: var(--c-text-muted);
}

.road__board {
    --marker: 22px;

    position: relative;
    height: clamp(620px, 52vw, 700px);
    margin-top: var(--space-6);
}

.road__route {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
}

.road__path {
    fill: none;
    stroke: var(--c-accent);
    stroke-width: 2;
    stroke-dasharray: 2 9;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
    opacity: 0.8;
}

.road__mask-path {
    fill: none;
    stroke: #fff;
    stroke-width: 60;
    stroke-dasharray: 1 1;
}

.road__timeline {
    display: contents;
}

.road__rail {
    display: none;
}

.road__steps {
    margin: 0;
    padding: 0;
    list-style: none;
}

.road__step {
    position: absolute;
    left: var(--x);
    top: var(--y);
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: start;
    column-gap: var(--space-3);
    width: min(360px, 34%);
    padding-left: calc(var(--marker) + var(--space-4));
    /* Margins rather than `translate`, for the same GSAP reason as .road__card. */
    margin: calc(var(--marker) / -2) 0 0 calc(var(--marker) / -2);
}

.road__marker {
    position: absolute;
    left: 0;
    top: 0;
    width: var(--marker);
    height: var(--marker);
    border: 2px solid var(--c-accent);
    border-radius: 50%;
    background: var(--c-canvas);
}

.road__step--final .road__marker {
    background: var(--c-accent);
    box-shadow: 0 0 0 5px rgb(245 163 11 / 0.18);
}

.road__num {
    font-size: clamp(3rem, 2rem + 2.6vw, 4.5rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.8;
    color: rgb(248 250 252 / 0.12);
    margin-top: -0.06em;
}

.road__copy {
    display: grid;
    gap: var(--space-1);
}

.road__title {
    font-size: var(--fs-h3);
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    line-height: 1;
    text-transform: uppercase;
}

.road__step--final .road__title {
    font-size: calc(var(--fs-h3) * 1.25);
}

.road__body {
    font-size: var(--fs-body);
    line-height: 1.5;
    color: color-mix(in srgb, var(--c-text) 68%, var(--c-text-muted));
}

.road__goal {
    position: absolute;
    left: 68%;
    top: 50%;
    width: 14px;
    height: 14px;
    translate: -50% -50%;
    border-radius: 50%;
    background: var(--c-accent);
    box-shadow: 0 0 0 6px rgb(245 163 11 / 0.15);
}

/* Centred with inset + align-content, not `translate`: GSAP folds a CSS translate into its own
   transform when it animates this element, and that offset then survives a switch to the
   mobile layout (e.g. rotating a phone), pulling the card up over the steps. */
.road__card {
    position: absolute;
    right: 3%;
    inset-block: 0;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: var(--space-3);
}

.road__card :deep(.card) {
    --w: clamp(280px, 24vw, 340px);
}

.road__card-label {
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-accent);
}

@media (max-width: 899px) {
    .road__board {
        --marker: 18px;

        height: auto;
        padding-left: calc(var(--marker) + var(--space-4));
    }

    .road__route,
    .road__goal {
        display: none;
    }

    .road__timeline {
        position: relative;
        display: block;
    }

    .road__rail {
        position: absolute;
        left: calc((var(--marker) + var(--space-4)) * -1 + var(--marker) / 2 - 1px);
        top: calc(0.3em + var(--marker) / 2);
        bottom: calc(var(--space-7) * -1 + var(--space-2));
        display: block;
        width: 2px;
        background: repeating-linear-gradient(to bottom, var(--c-accent) 0 3px, transparent 3px 11px);
        opacity: 0.8;
    }

    .road__steps {
        display: grid;
        gap: var(--space-6);
    }

    .road__step {
        position: relative;
        left: auto;
        top: auto;
        width: auto;
        padding-left: 0;
        margin: 0;
    }

    .road__marker {
        left: calc((var(--marker) + var(--space-4)) * -1);
        top: 0.3em;
    }

    .road__card {
        position: relative;
        right: auto;
        inset-block: auto;
        margin-top: var(--space-7);
        margin-left: calc((var(--marker) + var(--space-4)) * -1);
    }

    .road__card :deep(.card) {
        --w: min(300px, 78vw);
    }
}
</style>
