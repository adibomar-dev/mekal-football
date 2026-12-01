<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { heroCopy, heroSlides } from '@/data/heroSlides'
import { useSlider } from '@/composables/useSlider'
import { useParallax } from '@/composables/useParallax'
import { site } from '@/config/site'
import crest from '@/assets/mekal-crest.png'
import { holdPage, preloadImages } from '@/composables/usePageLoader'

const total = heroSlides.length
const { index, direction, cycle, paused, interval, go, next, prev, pause, resume, onKeydown, onPointerDown, onPointerUp, onPointerCancel } = useSlider(total)
const stage = ref<HTMLElement | null>(null)
const parallax = useParallax(stage)

const active = computed(() => heroSlides[index.value]!)

holdPage(Promise.all([preloadImages([active.value.image.src, crest]), document.fonts.ready]))
const counter = computed(() => `${String(index.value + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`)
const transitionName = computed(() => (direction.value === 1 ? 'slide-next' : 'slide-prev'))
const nameChars = computed(() => Math.max(active.value.name.length, 6))
const wordChars = computed(() => Math.max(...active.value.name.split(' ').map((word) => word.length), 5))
const altText = computed(() => `${active.value.name}, ${active.value.position}, number ${active.value.shirtNumber}`)
const cardLink = computed(() => ({ name: 'player', params: { slug: active.value.playerSlug } }))

const onStageLeave = () => {
  onPointerCancel()
  parallax.reset()
}

const onFocusIn = (event: FocusEvent) => {
  if ((event.target as HTMLElement).matches(':focus-visible')) pause('focus')
}

const onFocusOut = (event: FocusEvent) => {
  const root = event.currentTarget as HTMLElement
  if (!root.contains(event.relatedTarget as Node | null)) resume('focus')
}

onMounted(() => heroSlides.forEach((slide) => Object.assign(new Image(), { src: window.innerWidth < 720 ? slide.image.srcSmall : slide.image.src })))
</script>

<template>
  <section class="hero" aria-roledescription="carousel" aria-label="Mekal FC players" @focusin="onFocusIn" @focusout="onFocusOut" @keydown="onKeydown">
    <div ref="stage" class="container hero__stage" :class="{ 'has-parallax': parallax.enabled.value }" @pointerdown="onPointerDown" @pointerup="onPointerUp" @pointercancel="onPointerCancel" @pointermove="parallax.onPointerMove" @pointerleave="onStageLeave">
      <div class="hero__layer hero__layer--crest" aria-hidden="true">
        <img class="hero__crest" :src="crest" alt="" width="437" height="457" />
      </div>

      <div class="hero__layer hero__layer--name" aria-hidden="true">
        <Transition name="name-fade">
          <p :key="active.id" class="hero__name" :style="{ '--chars': nameChars, '--word-chars': wordChars }">{{ active.name }}</p>
        </Transition>
      </div>

      <div class="hero__layer hero__layer--player hero__players">
        <Transition :name="transitionName">
          <picture :key="active.id" class="hero__player">
            <source media="(max-width: 720px)" :srcset="active.image.srcSmall" />
            <img :src="active.image.src" :alt="altText" :width="active.image.width" :height="active.image.height" draggable="false" :fetchpriority="index === 0 ? 'high' : 'auto'" />
          </picture>
        </Transition>
      </div>

      <blockquote class="hero__quote">
        <p>“{{ heroCopy.quote }}”</p>
        <footer>
          <span class="accent">{{ site.hashtag }}</span>
          <span class="muted">{{ heroCopy.attribution }}</span>
        </footer>
      </blockquote>

      <div class="hero__accent" @mouseenter="pause('hover')" @mouseleave="resume('hover')">
        <Transition name="fade-up" mode="out-in">
          <div :key="active.id" class="hero__accent-inner">
            <span class="hero__number num" aria-hidden="true">{{ active.shirtNumber }}</span>
            <span class="hero__identity">
              <span class="hero__position">{{ active.position }}</span>
              <span class="hero__player-name">{{ active.name }}</span>
            </span>
            <RouterLink class="hero__card-link" :to="cardLink" :aria-label="`View ${active.name}'s player card`">
              <span>View player card</span>
              <span class="hero__card-link-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </span>
            </RouterLink>
          </div>
        </Transition>
      </div>

      <a class="hero__showcase" :href="site.instagramUrl" target="_blank" rel="noopener" @mouseenter="pause('hover')" @mouseleave="resume('hover')">
        <span class="hero__showcase-thumb">
          <img :src="crest" alt="" width="437" height="457" />
        </span>
        <span class="hero__showcase-copy">
          <span class="eyebrow">{{ heroCopy.showcase.eyebrow }}</span>
          <span class="hero__showcase-title">{{ heroCopy.showcase.title }}</span>
          <span class="hero__showcase-cta">
            {{ heroCopy.showcase.cta }}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </span>
        </span>
      </a>

      <div class="hero__controls" @mouseenter="pause('hover')" @mouseleave="resume('hover')">
        <button class="hero__arrow" type="button" aria-label="Previous player" @click="prev">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <div class="hero__pills" role="tablist" aria-label="Choose player">
          <button
            v-for="(slide, i) in heroSlides"
            :key="slide.id"
            class="hero__pill"
            type="button"
            role="tab"
            :aria-selected="i === index"
            :aria-label="slide.name"
            :tabindex="i === index ? 0 : -1"
            @click="go(i)"
          >
            <span v-if="i === index" :key="cycle" class="hero__pill-fill" :class="{ 'is-paused': paused }" :style="{ animationDuration: `${interval}ms` }" />
          </button>
        </div>
        <button class="hero__arrow" type="button" aria-label="Next player" @click="next">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
        <span class="hero__counter num">{{ counter }}</span>
      </div>

      <p class="sr-only" aria-live="polite">{{ `Player ${index + 1} of ${total}: ${altText}` }}</p>
    </div>
  </section>
</template>

<style scoped>
.hero {
  --stage-h: clamp(600px, calc(100svh - 64px), 820px);
  --edge: clamp(24px, 5vh, 48px);

  position: relative;
  overflow: hidden;
  margin-top: -64px;
  padding-top: 64px;
  background:
    radial-gradient(50% 60% at 50% 62%, rgb(245 163 11 / 0.14), transparent 70%),
    linear-gradient(to bottom, var(--c-canvas), var(--c-surface-sunken) 55%, var(--c-canvas));
}

.hero__stage {
  position: relative;
  height: var(--stage-h);
  container-type: inline-size;
  touch-action: pan-y;
  user-select: none;
}

.hero__layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  transition: transform 900ms cubic-bezier(0.16, 1, 0.3, 1);
  will-change: transform;
}

.hero__layer--crest {
  z-index: 0;
  transform: translate3d(calc(var(--px, 0) * -8px), calc(var(--py, 0) * -6px), 0);
}

.hero__layer--name {
  z-index: 1;
  transform: translate3d(calc(var(--px, 0) * 14px), calc(var(--py, 0) * 8px), 0);
}

.hero__layer--player {
  z-index: 3;
  transform: translate3d(calc(var(--px, 0) * -22px), calc(var(--py, 0) * -10px), 0);
}

.hero__stage:not(.has-parallax) .hero__layer {
  transform: none;
}

.hero__crest {
  position: absolute;
  left: 50%;
  top: 46%;
  z-index: 0;
  width: min(70vh, 560px);
  height: auto;
  translate: -50% -50%;
  opacity: 0.07;
  filter: grayscale(1);
  pointer-events: none;
}

.hero__name {
  position: absolute;
  inset-inline: 0;
  top: 52%;
  z-index: 1;
  translate: 0 -50%;
  font-size: min(calc(94cqw / (var(--chars) * 0.5)), 22rem);
  font-stretch: 62%;
  font-weight: 900;
  line-height: 0.82;
  letter-spacing: -0.02em;
  text-align: center;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--c-accent);
  pointer-events: none;
}

.name-fade-enter-active,
.name-fade-leave-active {
  transition: opacity 480ms var(--ease-out);
}

.name-fade-enter-from,
.name-fade-leave-to {
  opacity: 0;
}

.hero__player {
  position: absolute;
  left: 50%;
  bottom: 0;
  height: 92%;
  translate: -50% 0;
}

.hero__player img {
  width: auto;
  height: 100%;
  max-width: min(72vw, 620px);
  object-fit: contain;
  object-position: bottom center;
  filter: drop-shadow(0 24px 40px rgb(0 0 0 / 0.55));
}

.slide-next-enter-active,
.slide-next-leave-active,
.slide-prev-enter-active,
.slide-prev-leave-active {
  transition:
    opacity 520ms var(--ease-out),
    transform 720ms var(--ease-out);
}

.slide-next-enter-from { opacity: 0; transform: translateX(8%); }
.slide-next-leave-to { opacity: 0; transform: translateX(-8%); }
.slide-prev-enter-from { opacity: 0; transform: translateX(-8%); }
.slide-prev-leave-to { opacity: 0; transform: translateX(8%); }

.fade-up-enter-active,
.fade-up-leave-active {
  transition: opacity 240ms var(--ease-out), transform 240ms var(--ease-out);
}

.fade-up-enter-from { opacity: 0; transform: translateY(10px); }
.fade-up-leave-to { opacity: 0; transform: translateY(-10px); }

.hero__quote {
  position: absolute;
  top: clamp(32px, 7vh, 72px);
  left: var(--gutter);
  z-index: 4;
  display: grid;
  gap: var(--space-3);
  max-width: 340px;
  margin: 0;
}

.hero__quote p {
  font-size: 1.375rem;
  font-stretch: 75%;
  font-weight: 800;
  line-height: 1.05;
  text-transform: uppercase;
}

.hero__quote footer {
  display: grid;
  gap: 2px;
  font-size: var(--fs-small);
  font-weight: 600;
}

.hero__accent {
  position: absolute;
  top: clamp(28px, 6vh, 64px);
  right: var(--gutter);
  z-index: 4;
}

.hero__accent-inner {
  display: grid;
  justify-items: end;
  text-align: right;
}

.hero__number {
  margin-right: -0.04em;
  font-size: clamp(4.5rem, 7.5vw, 7rem);
  font-stretch: 62%;
  font-weight: 800;
  line-height: 0.78;
  letter-spacing: -0.03em;
  color: var(--c-text);
}

.hero__identity {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--c-line);
}

.hero__position {
  display: inline-grid;
  place-items: center;
  min-width: 34px;
  height: 22px;
  padding-inline: 7px;
  border-radius: 5px;
  background: var(--c-accent);
  color: var(--c-on-accent);
  font-size: 0.75rem;
  font-stretch: 85%;
  font-weight: 850;
  letter-spacing: 0.06em;
  line-height: 1;
}

.hero__player-name {
  font-size: 0.75rem;
  font-weight: 650;
  letter-spacing: 0.14em;
  line-height: 1;
  text-transform: uppercase;
  color: var(--c-text);
  white-space: nowrap;
}

.hero__card-link {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-top: var(--space-4);
  padding: 4px 4px 4px 14px;
  border: 1px solid var(--c-line-strong);
  border-radius: var(--radius-pill);
  background: rgb(248 250 252 / 0.03);
  font-size: 0.6875rem;
  font-weight: 650;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--c-text);
  pointer-events: auto;
  transition:
    border-color var(--dur-med) var(--ease-out),
    background var(--dur-med) var(--ease-out),
    transform var(--dur-med) var(--ease-out);
}

.hero__card-link-icon {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgb(248 250 252 / 0.08);
  transition: background var(--dur-med) var(--ease-out), color var(--dur-med) var(--ease-out);
}

.hero__card-link svg,
.hero__showcase-cta svg {
  width: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform var(--dur-med) var(--ease-out);
}

.hero__card-link:hover {
  border-color: rgb(245 163 11 / 0.5);
  background: var(--c-accent-soft);
  transform: translateX(-2px);
}

.hero__card-link:hover .hero__card-link-icon {
  background: var(--c-accent);
  color: var(--c-on-accent);
}

.hero__card-link:hover svg {
  transform: translateX(2px);
}

.hero__showcase {
  position: absolute;
  right: var(--gutter);
  bottom: var(--edge);
  z-index: 4;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 270px;
  padding: var(--space-2);
  padding-right: var(--space-4);
  border: 1px solid var(--c-line);
  border-radius: var(--radius-lg);
  background: var(--c-glass);
  backdrop-filter: blur(var(--blur-glass));
  -webkit-backdrop-filter: blur(var(--blur-glass));
  font-size: var(--fs-small);
  transition:
    transform var(--dur-med) var(--ease-out),
    border-color var(--dur-med) var(--ease-out),
    background var(--dur-med) var(--ease-out),
    box-shadow var(--dur-med) var(--ease-out);
}

.hero__showcase:hover {
  transform: translateY(-3px);
  border-color: rgb(245 163 11 / 0.35);
  background: rgb(24 29 38 / 0.86);
  box-shadow: 0 18px 40px -18px rgb(0 0 0 / 0.8), 0 0 0 1px rgb(245 163 11 / 0.08);
}

.hero__showcase-thumb {
  flex: none;
  display: grid;
  place-items: center;
  width: 68px;
  aspect-ratio: 4 / 5;
  overflow: hidden;
  border-radius: var(--radius-md);
  background: radial-gradient(90% 90% at 50% 20%, rgb(245 163 11 / 0.35), #0d1015 75%);
}

.hero__showcase-thumb img {
  width: 62%;
  height: auto;
  transition: transform 500ms var(--ease-out);
}

.hero__showcase:hover .hero__showcase-thumb img {
  transform: scale(1.1) rotate(-3deg);
}

.hero__showcase-copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.hero__showcase-title {
  font-size: 1.25rem;
  font-stretch: var(--font-display-stretch);
  font-weight: var(--font-display-weight);
  line-height: 1.05;
  text-transform: uppercase;
}

.hero__showcase-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  margin-top: var(--space-2);
  font-size: var(--fs-label);
  font-weight: 650;
  letter-spacing: 0.06em;
  color: var(--c-accent);
}

.hero__showcase:hover .hero__showcase-cta svg {
  transform: translateX(4px);
}

.hero__controls {
  position: absolute;
  left: var(--gutter);
  bottom: var(--edge);
  z-index: 5;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  opacity: 0.75;
  transition: opacity var(--dur-med) var(--ease-out);
}

.hero__controls:hover,
.hero__controls:focus-within {
  opacity: 1;
}

.hero__arrow {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--c-text-muted);
  cursor: pointer;
  transition: color var(--dur-fast), background var(--dur-fast);
}

.hero__arrow:hover {
  color: var(--c-text);
  background: rgb(248 250 252 / 0.06);
}

.hero__arrow svg {
  width: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.hero__pills {
  display: flex;
  align-items: center;
  gap: 4px;
}

.hero__pill {
  position: relative;
  width: 14px;
  height: 2px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: rgb(248 250 252 / 0.22);
  overflow: hidden;
  cursor: pointer;
  transition: width var(--dur-med) var(--ease-out), background var(--dur-fast);
}

.hero__pill::before {
  content: '';
  position: absolute;
  inset: -10px -2px;
}

.hero__pill:hover {
  background: rgb(248 250 252 / 0.36);
}

.hero__pill[aria-selected='true'] {
  width: 32px;
}

.hero__pill-fill {
  position: absolute;
  inset: 0;
  background: rgb(248 250 252 / 0.7);
  transform-origin: left;
  animation: pill-progress linear forwards;
}

.hero__pill-fill.is-paused {
  animation-play-state: paused;
}

@keyframes pill-progress {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

.hero__counter {
  padding-left: var(--space-1);
  font-size: 0.625rem;
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--c-text-muted);
}

@media (max-width: 1024px) {
  .hero__quote {
    max-width: 260px;
  }

  .hero__showcase {
    width: 250px;
  }
}

@media (max-width: 760px) {
  .hero {
    --stage-h: clamp(560px, calc(100svh - 64px), 700px);
  }

  .hero__name {
    top: 46%;
    font-size: min(calc(94cqw / (var(--word-chars) * 0.5)), 9rem);
    line-height: 0.84;
    white-space: normal;
    word-spacing: 100vw;
  }

  .hero__crest {
    width: 70vw;
  }

  .hero__player {
    height: 64%;
    bottom: 96px;
  }

  .hero__player img {
    max-width: 82vw;
  }

  .hero__quote {
    top: var(--space-5);
    max-width: 56%;
  }

  .hero__quote p {
    font-size: 1.0625rem;
  }

  .hero__quote footer .muted,
  .hero__player-name,
  .hero__showcase-thumb {
    display: none;
  }

  .hero__accent {
    top: var(--space-4);
  }

  .hero__number {
    font-size: 3.5rem;
  }

  .hero__identity {
    margin-top: var(--space-2);
    padding-top: 0;
    border-top: 0;
  }

  .hero__card-link {
    margin-top: var(--space-3);
    padding: 3px 3px 3px 10px;
    font-size: 0.625rem;
  }

  .hero__card-link-icon {
    width: 20px;
    height: 20px;
  }

  .hero__showcase {
    left: var(--gutter);
    right: var(--gutter);
    bottom: var(--space-4);
    width: auto;
    padding: var(--space-3) var(--space-4);
  }

  .hero__showcase-copy {
    width: 100%;
    grid-template-columns: 1fr auto;
    align-items: center;
  }

  .hero__showcase-copy .eyebrow {
    grid-column: 1 / -1;
  }

  .hero__showcase-cta {
    margin-top: 0;
  }

  .hero__controls {
    left: 50%;
    bottom: calc(var(--space-4) + 84px);
    translate: -50% 0;
  }

  .hero__counter {
    display: none;
  }
}
</style>
