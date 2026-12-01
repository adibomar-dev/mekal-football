<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { site } from '@/config/site'
import crest from '@/assets/mekal-crest.png'

const route = useRoute()
const scrolled = ref(false)
const inSquad = computed(() => route.name === 'squad' || route.name === 'player')

const onScroll = () => {
  scrolled.value = window.scrollY > 12
}

onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <header class="header" data-site-header :class="{ 'header--solid': scrolled }">
    <div class="container header__inner">
      <RouterLink to="/" class="header__brand">
        <img :src="crest" alt="" width="32" height="33" />
        <span>{{ site.shortName }}</span>
      </RouterLink>
      <nav class="header__nav" aria-label="Primary">
        <RouterLink to="/" exact-active-class="is-active">Home</RouterLink>
        <RouterLink to="/squad" :class="{ 'is-active': inSquad }" :aria-current="inSquad ? 'page' : undefined">Squad</RouterLink>
      </nav>
      <a class="btn btn--primary btn--sm header__cta" :href="site.instagramUrl" target="_blank" rel="noopener" :aria-label="`Join us now — DM ${site.handle} on Instagram`">
        Join Us Now!
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </a>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: 1px solid transparent;
  transition: background var(--dur-med) var(--ease-out), border-color var(--dur-med) var(--ease-out);
}

.header--solid {
  background: var(--c-glass);
  border-color: var(--c-line);
  backdrop-filter: blur(var(--blur-glass));
  -webkit-backdrop-filter: blur(var(--blur-glass));
}

.header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  height: 64px;
}

.header__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 1.25rem;
  font-stretch: var(--font-display-stretch);
  font-weight: var(--font-display-weight);
  text-transform: uppercase;
  white-space: nowrap;
}

.header__brand img {
  width: 32px;
  height: auto;
}

.header__nav {
  display: flex;
  gap: var(--space-5);
  font-size: var(--fs-small);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.header__nav a {
  position: relative;
  color: var(--c-text-muted);
  transition: color var(--dur-fast);
}

.header__nav a:hover,
.header__nav a.is-active {
  color: var(--c-text);
}

.header__nav a.is-active::after {
  content: '';
  position: absolute;
  inset: auto 0 -6px;
  height: 2px;
  background: var(--c-accent);
}
.header__inner > .btn {
  white-space: nowrap;
}

.header__cta {
  gap: 4px;
  padding-right: 9px;
  text-transform: none;
  letter-spacing: 0.01em;
  font-size: var(--fs-small);
}

.header__cta svg {
  width: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform var(--dur-fast) var(--ease-out);
}

.header__cta:hover svg {
  transform: translateX(2px);
}

@media (hover: none) {
  .header--solid {
    background: rgb(18 22 29 / 0.94);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}

@media (max-width: 480px) {
  .header__brand span {
    display: none;
  }

  .header__nav {
    gap: var(--space-4);
  }
}
</style>
