<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { ATTRIBUTES, type Player } from '@/types/player'
import { statLabels } from '@/utils/playerRating'
import { useHoloTilt } from '@/composables/useHoloTilt'
import { CARD_CLIP_TRANSFORM, CARD_FRAME_MASK, CARD_INNER_TRANSFORM, CARD_PATH, CARD_VIEWBOX } from './cardShape'
import { CARD_PORTRAIT, PORTRAIT_OUTPUT, type NormalizedRect } from '@/utils/portraitFrame'
import crest from '@/assets/mekal-crest.png'
import placeholder from '@/assets/cards/player-placeholder.webp'

export type CardVariant = 'compact' | 'full' | 'export' | 'mini'

/** portraitFrame: live preview of an unsaved portrait, placed exactly as the photo editor will save it. */
const props = withDefaults(defineProps<{ player: Player; variant?: CardVariant; interactive?: boolean; locked?: boolean; holo?: boolean; captain?: boolean; label?: string; overall?: number; portraitFrame?: NormalizedRect | null }>(), { variant: 'full', interactive: false, locked: false, holo: true, captain: false, label: undefined, overall: undefined, portraitFrame: null })

const root = ref<HTMLElement | null>(null)
const photoFailed = ref(false)
const uid = useId()
const metalId = `card-metal-${uid}`
const clipId = `card-clip-${uid}`
const theme = ref({ dark: '', mid: '', light: '', ink: '' })

const holo = useHoloTilt(root)
const holoHandlers = { pointerenter: holo.onPointerEnter, pointermove: holo.onPointerMove, pointerdown: holo.onPointerDown, pointerup: holo.onPointerUp, pointerleave: holo.onPointerLeave, pointercancel: holo.onPointerCancel }

const viewBox = `0 0 ${CARD_VIEWBOX.width} ${CARD_VIEWBOX.height}`
const portraitSrc = computed(() => (!props.locked && !photoFailed.value && props.player.avatarUrl) || placeholder)
const usesPlaceholder = computed(() => portraitSrc.value === placeholder)
const footLabel = computed(() => (props.locked ? 'Locked' : { left: 'Left foot', right: 'Right foot', both: 'Both feet' }[props.player.preferredFoot]))
const shirtNumber = computed(() => (props.locked ? '#??' : props.player.shirtNumber ? `#${String(props.player.shirtNumber).padStart(2, '0')}` : null))
const displayOverall = computed(() => props.overall ?? props.player.overall)
const overallLabel = computed(() => (props.locked ? '??' : displayOverall.value))
const positionLabel = computed(() => (props.locked ? '???' : props.player.position))
const ariaLabel = computed(() => (props.locked ? `Locked Mekalista card for ${props.player.name}` : `${props.player.name}, ${displayOverall.value} rated ${props.player.position}, ${props.player.rarity} card`))
const displayName = computed(() => props.label ?? props.player.name)
const nameScale = computed(() => Math.min(1, 10 / Math.max(displayName.value.length, 1)))
const pointerHandlers = computed(() => (props.holo && props.variant !== 'mini' ? holoHandlers : {}))
const surfaceStyle = computed(() => ({ '--card-clip': `url(#${clipId})`, '--card-frame-mask': CARD_FRAME_MASK, '--name-scale': nameScale.value }))
const framed = computed(() => Boolean(props.portraitFrame && !props.locked && props.player.avatarUrl && !photoFailed.value))

// One portrait geometry for every card and for the photo editor (see utils/portraitFrame).
const portraitStyle = computed(() => {
    const box = CARD_PORTRAIT.boxes[props.variant === 'mini' ? 'mini' : 'full']
    return { top: `${box.top * 100}%`, right: `${box.right * 100}%`, bottom: `${box.bottom * 100}%`, left: `${box.left * 100}%`, '--portrait-zoom': CARD_PORTRAIT.zoom, '--portrait-ratio': `${PORTRAIT_OUTPUT.width} / ${PORTRAIT_OUTPUT.height}` }
})

const frameStyle = computed(() => {
    const frame = props.portraitFrame
    return frame ? { left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%` } : {}
})

const attributes = computed(() => {
    const labels = statLabels(props.player.position)
    return ATTRIBUTES.map((key) => ({ key, label: labels[key], value: props.locked ? '??' : props.player.attributes[key] }))
})

const readTheme = () => {
    if (!root.value) return
    const styles = getComputedStyle(root.value)
    const token = (name: string) => styles.getPropertyValue(name).trim()
    theme.value = { dark: token('--metal-dark'), mid: token('--metal-mid'), light: token('--metal-light'), ink: token('--ink') }
}

const onPhotoError = () => {
    photoFailed.value = true
}

watch(() => props.player.avatarUrl, () => {
    photoFailed.value = false
})

watch(() => props.player.rarity, () => nextTick(readTheme))

onMounted(readTheme)

defineExpose({ el: root })
</script>

<template>
    <article
        ref="root"
        class="card"
        :class="[`card--${variant}`, `rarity--${player.rarity}`, { 'card--interactive': interactive, 'card--locked': locked }]"
        :style="surfaceStyle"
        :aria-label="ariaLabel"
        v-on="pointerHandlers"
    >
        <div class="card__rotor">
            <div class="card__surface" aria-hidden="true">
                <div class="card__base" />
                <svg class="card__pattern" :viewBox="viewBox" preserveAspectRatio="none">
                    <polygon class="card__shard card__shard--faint" points="0,150 128,64 168,64 0,214" />
                    <polygon class="card__shard card__shard--mid" points="246,176 360,118 360,206 288,250" />
                    <polygon class="card__shard card__shard--bright" points="300,258 360,226 360,296" />
                    <polygon class="card__shard card__shard--mid" points="272,306 360,284 360,334 312,346" />
                    <polygon class="card__shard card__shard--faint" points="0,306 62,252 112,252 0,364" />
                    <polygon class="card__shard card__shard--bright" points="18,404 132,330 92,384 0,436" />
                    <polygon class="card__shard card__shard--faint" points="148,384 300,300 334,300 210,392" />
                </svg>
                <div class="card__halftone" />
                <img class="card__watermark" :src="crest" alt="" width="437" height="457" />
                <div class="card__portrait" :style="portraitStyle">
                    <div v-if="framed" class="card__canvas">
                        <img class="card__framed" :src="player.avatarUrl!" :style="frameStyle" alt="" draggable="false" @error="onPhotoError" />
                    </div>
                    <img
                        v-else
                        :key="portraitSrc"
                        :src="portraitSrc"
                        :class="{ 'is-placeholder': usesPlaceholder, 'is-locked': locked }"
                        alt=""
                        crossorigin="anonymous"
                        loading="lazy"
                        decoding="async"
                        draggable="false"
                        @error="onPhotoError"
                    />
                </div>
            </div>

            <div class="card__info">
                <div class="card__rating">
                    <span class="card__ovr num">{{ overallLabel }}</span>
                    <span class="card__position">{{ positionLabel }}</span>
                    <span class="card__foot">{{ footLabel }}</span>
                    <span class="card__rule" aria-hidden="true" />
                </div>

                <div v-if="shirtNumber && variant !== 'mini'" class="card__meta">
                    <span class="card__number num">{{ shirtNumber }}</span>
                </div>

                <span v-if="captain" class="card__captain" aria-label="Captain">C</span>

                <svg v-if="locked" class="card__lock" viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="5" y="10.5" width="14" height="10" rx="2" />
                    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
                    <circle cx="12" cy="15.5" r="1.4" />
                </svg>

                <div class="card__nameplate">
                    <h3 class="card__name">{{ displayName }}</h3>
                </div>

                <dl class="card__stats">
                    <div v-for="item in attributes" :key="item.key" class="card__stat">
                        <dt>{{ item.label }}</dt>
                        <dd class="num">{{ item.value }}</dd>
                    </div>
                </dl>
            </div>

            <svg class="card__frame" :viewBox="viewBox" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                    <clipPath :id="clipId" clipPathUnits="objectBoundingBox">
                        <path :d="CARD_PATH" :transform="CARD_CLIP_TRANSFORM" />
                    </clipPath>
                    <linearGradient :id="metalId" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" :stop-color="theme.light" />
                        <stop offset="0.16" :stop-color="theme.mid" />
                        <stop offset="0.36" :stop-color="theme.dark" />
                        <stop offset="0.52" :stop-color="theme.light" />
                        <stop offset="0.7" :stop-color="theme.mid" />
                        <stop offset="0.86" :stop-color="theme.dark" />
                        <stop offset="1" :stop-color="theme.light" />
                    </linearGradient>
                </defs>
                <path :d="CARD_PATH" fill="none" stroke-linejoin="round" :stroke="theme.ink" stroke-width="14" stroke-opacity="0.12" />
                <path :d="CARD_PATH" fill="none" stroke-linejoin="round" :stroke="`url(#${metalId})`" stroke-width="7" />
                <path :d="CARD_PATH" fill="none" stroke-linejoin="round" :stroke="theme.mid" stroke-width="1.4" stroke-opacity="0.75" :transform="CARD_INNER_TRANSFORM" />
            </svg>
            <div class="card__frame-shine" aria-hidden="true" data-export-exclude />

            <div class="card__foil" aria-hidden="true" data-export-exclude />
            <div class="card__specular" aria-hidden="true" data-export-exclude />
        </div>
    </article>
</template>

<style scoped>
.card {
    --w: var(--card-width);
    --from: var(--rarity-gold-from);
    --to: var(--rarity-gold-to);
    --deep: var(--rarity-gold-deep);
    --ink: var(--rarity-gold-ink);
    --shard: var(--rarity-gold-shard);
    --metal-dark: var(--rarity-gold-metal-dark);
    --metal-mid: var(--rarity-gold-metal-mid);
    --metal-light: var(--rarity-gold-metal-light);
    --foil: var(--rarity-gold-foil);
    --edge: calc(var(--w) * 0.014);

    position: relative;
    width: var(--w);
    aspect-ratio: 360 / 540;
    font-size: calc(var(--w) / 20);
    color: var(--c-text);
    /* Both directions: cards sit in horizontal rails (squad section on mobile), and `pan-y` alone
       stopped a swipe that started on a card from scrolling the rail. The tilt is cancelled as
       soon as the browser takes the gesture (pointercancel). */
    touch-action: manipulation;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
}

.rarity--bronze { --from: var(--rarity-bronze-from); --to: var(--rarity-bronze-to); --deep: var(--rarity-bronze-deep); --ink: var(--rarity-bronze-ink); --shard: var(--rarity-bronze-shard); --metal-dark: var(--rarity-bronze-metal-dark); --metal-mid: var(--rarity-bronze-metal-mid); --metal-light: var(--rarity-bronze-metal-light); --foil: var(--rarity-bronze-foil); }
.rarity--silver { --from: var(--rarity-silver-from); --to: var(--rarity-silver-to); --deep: var(--rarity-silver-deep); --ink: var(--rarity-silver-ink); --shard: var(--rarity-silver-shard); --metal-dark: var(--rarity-silver-metal-dark); --metal-mid: var(--rarity-silver-metal-mid); --metal-light: var(--rarity-silver-metal-light); --foil: var(--rarity-silver-foil); }
.rarity--gold { --from: var(--rarity-gold-from); --to: var(--rarity-gold-to); --deep: var(--rarity-gold-deep); --ink: var(--rarity-gold-ink); --shard: var(--rarity-gold-shard); --metal-dark: var(--rarity-gold-metal-dark); --metal-mid: var(--rarity-gold-metal-mid); --metal-light: var(--rarity-gold-metal-light); --foil: var(--rarity-gold-foil); }
.rarity--special { --from: var(--rarity-special-from); --to: var(--rarity-special-to); --deep: var(--rarity-special-deep); --ink: var(--rarity-special-ink); --shard: var(--rarity-special-shard); --metal-dark: var(--rarity-special-metal-dark); --metal-mid: var(--rarity-special-metal-mid); --metal-light: var(--rarity-special-metal-light); --foil: var(--rarity-special-foil); }
.rarity--og { --from: var(--rarity-og-from); --to: var(--rarity-og-to); --deep: var(--rarity-og-deep); --ink: var(--rarity-og-ink); --shard: var(--rarity-og-shard); --metal-dark: var(--rarity-og-metal-dark); --metal-mid: var(--rarity-og-metal-mid); --metal-light: var(--rarity-og-metal-light); --foil: var(--rarity-og-foil); }

.card--compact { --w: 232px; }
.card--full { --w: var(--card-width); }
.card--export { --w: 360px; }
.card--mini { --w: var(--mini-card-width, 96px); }

.card--interactive {
    cursor: pointer;
}

.card__rotor {
    position: absolute;
    inset: var(--edge);
}

.card.is-holo-active .card__rotor {
    transform: perspective(900px) rotateX(var(--holo-rx, 0deg)) rotateY(var(--holo-ry, 0deg)) scale(var(--holo-lift, 1));
    will-change: transform;
}

.card__surface,
.card__frame-shine,
.card__foil,
.card__specular {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

.card__surface,
.card__foil,
.card__specular {
    clip-path: var(--card-clip);
}

.card__base {
    position: absolute;
    inset: 0;
    background:
        linear-gradient(to bottom, transparent 62%, rgb(0 0 0 / 0.42) 78%, rgb(0 0 0 / 0.62)),
        radial-gradient(120% 75% at 50% 28%, var(--from) 0%, var(--to) 58%, var(--deep) 100%);
}

.card__pattern {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    translate: calc(var(--holo-px, 0) * -0.25em) calc(var(--holo-py, 0) * -0.2em);
}

.card__shard {
    fill: var(--shard);
}

.card__shard--faint { opacity: 0.1; }
.card__shard--mid { opacity: 0.22; }
.card__shard--bright { opacity: 0.42; }

.card__halftone {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(circle, var(--ink) 0.7px, transparent 1.1px);
    background-size: 5px 5px;
    opacity: 0.16;
    mask-image: radial-gradient(40% 32% at 100% 46%, #000, transparent), radial-gradient(38% 30% at 0% 66%, #000, transparent);
    -webkit-mask-image: radial-gradient(40% 32% at 100% 46%, #000, transparent), radial-gradient(38% 30% at 0% 66%, #000, transparent);
}

.card__watermark {
    position: absolute;
    left: 50%;
    top: 10.5%;
    width: 90%;
    height: auto;
    aspect-ratio: 437 / 457;
    filter: grayscale(1) contrast(1.15);
    mix-blend-mode: luminosity;
    opacity: 0.2;
    translate: calc(-50% + var(--holo-px, 0) * -0.12em) calc(var(--holo-py, 0) * -0.1em);
}

.card__portrait {
    position: absolute;
    overflow: hidden;
    translate: calc(var(--holo-px, 0) * 0.3em) calc(var(--holo-py, 0) * 0.22em);
    mask-image: linear-gradient(to bottom, #000 80%, transparent 99%);
    -webkit-mask-image: linear-gradient(to bottom, #000 80%, transparent 99%);
}

.card__portrait > img,
.card__canvas {
    position: absolute;
    top: 0;
    left: 50%;
    width: auto;
    max-width: none;
    height: calc(100% * var(--portrait-zoom, 1.85));
    translate: -50% 0;
}

/* Stands in for the saved portrait image while editing: same size and anchor, so the preview is exact. */
.card__canvas {
    aspect-ratio: var(--portrait-ratio, 4 / 5);
    overflow: hidden;
}

.card__framed {
    position: absolute;
    max-width: none;
    user-select: none;
    pointer-events: none;
}

.card__portrait img.is-locked {
    filter: brightness(0.14) saturate(0.4) contrast(1.1);
}

.card__portrait img.is-placeholder {
    left: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 0;
    translate: none;
}

.card__info {
    position: absolute;
    inset: 0;
    translate: calc(var(--holo-px, 0) * 0.1em) calc(var(--holo-py, 0) * 0.08em);
    pointer-events: none;
}

.card__rating {
    position: absolute;
    top: 12.5%;
    left: 9%;
    display: grid;
    justify-items: start;
    line-height: 1;
    /* Keeps the rating readable over bright, uploaded photos. */
    text-shadow: 0 1px 0.25em rgb(0 0 0 / 0.55);
}

.card__ovr {
    font-size: 3.8em;
    font-style: italic;
    font-stretch: 78%;
    font-weight: 900;
    letter-spacing: -0.03em;
    line-height: 0.86;
}

.card__position {
    margin-top: 0.1em;
    font-size: 1.6em;
    font-style: italic;
    font-stretch: 80%;
    font-weight: 850;
    letter-spacing: 0.01em;
}

.card__foot {
    margin-top: 0.45em;
    font-size: 0.62em;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgb(248 250 252 / 0.62);
}

.card__rule {
    width: 2.6em;
    height: 0.2em;
    margin-top: 0.55em;
    background: var(--ink);
    transform: skewX(-20deg);
}

.card__meta {
    position: absolute;
    top: 13.5%;
    right: 7.5%;
    display: grid;
    justify-items: end;
    gap: 0.45em;
}

.card__number {
    text-shadow: 0 1px 0.25em rgb(0 0 0 / 0.55);
    font-size: 1.5em;
    font-style: italic;
    font-stretch: 80%;
    font-weight: 850;
    color: rgb(248 250 252 / 0.72);
}

.card__lock {
    position: absolute;
    top: 37%;
    left: 50%;
    width: 2.6em;
    translate: -50% -50%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.6;
    stroke-linecap: round;
    opacity: 0.9;
}

.card__lock circle {
    fill: var(--ink);
    stroke: none;
}

.card__nameplate {
    position: absolute;
    top: 68.6%;
    left: 9%;
    right: 9%;
    height: 8.6%;
    display: grid;
    place-items: center;
    clip-path: polygon(5% 0, 100% 0, 95% 100%, 0 100%);
    background:
        linear-gradient(90deg, transparent 4%, var(--ink) 30%, var(--ink) 70%, transparent 96%) top / 100% 1.5px no-repeat,
        linear-gradient(90deg, transparent 4%, color-mix(in srgb, var(--ink) 60%, transparent) 40%, transparent 96%) bottom / 100% 1px no-repeat,
        linear-gradient(100deg, rgb(0 0 0 / 0.68), rgb(0 0 0 / 0.42) 55%, rgb(0 0 0 / 0.66));
}

.card__name {
    margin: 0;
    font-size: calc(1.75em * var(--name-scale, 1));
    font-style: italic;
    font-stretch: 74%;
    font-weight: 900;
    letter-spacing: 0.01em;
    line-height: 1;
    text-transform: uppercase;
    white-space: nowrap;
}

.card__stats {
    position: absolute;
    top: 80%;
    left: 8.5%;
    right: 8.5%;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    margin: 0;
}

.card__stat {
    display: grid;
    justify-items: center;
    gap: 0.12em;
}

.card__stat + .card__stat {
    border-left: 1px solid rgb(248 250 252 / 0.12);
}

.card__stat dt {
    font-size: max(0.54em, 7px);
    font-weight: 700;
    letter-spacing: 0.08em;
    color: rgb(248 250 252 / 0.62);
}

.card__stat dd {
    margin: 0;
    font-size: max(1.22em, 13px);
    font-style: italic;
    font-stretch: 80%;
    font-weight: 900;
    line-height: 1;
}

.card__frame {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
}

.card__frame-shine {
    mask-image: var(--card-frame-mask);
    mask-size: 100% 100%;
    mask-repeat: no-repeat;
    -webkit-mask-image: var(--card-frame-mask);
    -webkit-mask-size: 100% 100%;
    -webkit-mask-repeat: no-repeat;
    background:
        linear-gradient(118deg, transparent 38%, rgb(255 255 255 / 0.85) 47%, rgb(255 255 255 / 0.95) 50%, rgb(255 255 255 / 0.85) 53%, transparent 62%) calc(100% - var(--holo-x, 36%) * 1.4) calc(var(--holo-y, 26%) * 0.6) / 320% 320% no-repeat,
        linear-gradient(118deg, transparent 44%, rgb(255 255 255 / 0.5) 50%, transparent 56%) calc(var(--holo-x, 36%) * 0.8 + 30%) 50% / 260% 260% no-repeat;
    mix-blend-mode: overlay;
    opacity: calc(0.5 + var(--holo-intensity, 0) * 0.5);
}

.card__foil {
    --foil-angle: calc(112deg + var(--holo-px, 0) * 22deg - var(--holo-py, 0) * 10deg);

    background:
        repeating-linear-gradient(var(--foil-angle), rgb(255 255 255 / 0.07) 0 1px, transparent 1px 4px),
        linear-gradient(
            var(--foil-angle),
            transparent 18%,
            hsl(165 55% 62% / 0.9) 32%,
            hsl(195 50% 68% / 0.9) 42%,
            hsl(265 32% 72% / 0.8) 52%,
            hsl(38 60% 68% / 0.85) 62%,
            transparent 78%
        );
    background-size: 100% 100%, 240% 240%;
    background-position: 0 0, var(--holo-x, 36%) var(--holo-y, 26%);
    mix-blend-mode: overlay;
    opacity: calc(var(--foil) * (0.12 + var(--holo-intensity, 0) * 0.3));
}

.card__specular {
    background:
        linear-gradient(118deg, transparent 40%, rgb(255 255 255 / 0.12) 46%, rgb(255 255 255 / 0.38) 49.5%, rgb(255 255 255 / 0.12) 53%, transparent 60%),
        linear-gradient(118deg, transparent 52%, rgb(255 255 255 / 0.16) 56%, transparent 60%),
        radial-gradient(ellipse 62% 13% at var(--holo-x, 36%) var(--holo-y, 26%), rgb(255 255 255 / 0.3), transparent 70%);
    background-size: 280% 280%, 280% 280%, 100% 100%;
    background-position: var(--holo-x, 36%) var(--holo-y, 26%), var(--holo-x, 36%) var(--holo-y, 26%), 0 0;
    background-repeat: no-repeat;
    mix-blend-mode: soft-light;
    opacity: calc(0.4 + var(--holo-intensity, 0) * 0.6);
}

@media (prefers-reduced-motion: reduce) {
    .card__pattern,
    .card__watermark,
    .card__portrait,
    .card__info {
        translate: none;
    }
}

.card__captain {
    position: absolute;
    top: 13%;
    right: 9%;
    display: grid;
    place-items: center;
    width: max(1.5em, 15px);
    height: max(1.5em, 15px);
    border-radius: 50%;
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-size: max(0.75em, 9px);
    font-style: italic;
    font-weight: 900;
    line-height: 1;
}

.card--mini {
    font-size: calc(var(--w) / 12);
}

.card--mini :is(.card__foot, .card__rule, .card__stats, .card__frame-shine, .card__foil, .card__specular, .card__halftone) {
    display: none;
}

.card--mini .card__rating {
    top: 11%;
    left: 11%;
}

.card--mini .card__ovr {
    font-size: max(2.2em, 15px);
}

.card--mini .card__position {
    font-size: max(0.85em, 8px);
    letter-spacing: 0.04em;
}

.card--mini .card__nameplate {
    top: 72%;
    left: 6%;
    right: 6%;
    height: 13%;
}

.card--mini .card__name {
    font-size: max(calc(1.05em * var(--name-scale, 1)), 8.5px);
}

.card--mini .card__watermark {
    width: 80%;
}
</style>
