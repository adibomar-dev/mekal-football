<script setup lang="ts">
import { site } from '@/config/site'
import crest from '@/assets/mekal-crest.png'

const year = new Date().getFullYear()
</script>

<template>
  <footer class="footer">
    <div class="container footer__inner">
      <div class="footer__brand">
        <img :src="crest" alt="" width="40" height="42" />
        <div>
          <p class="h3">{{ site.name }}</p>
          <p class="eyebrow">{{ site.hashtag }}</p>
        </div>
      </div>
      <nav class="footer__nav" aria-label="Footer">
        <RouterLink to="/">Home</RouterLink>
        <RouterLink to="/squad">Squad</RouterLink>
        <a :href="site.instagramUrl" target="_blank" rel="noopener">{{ site.handle }}</a>
      </nav>
      <p class="footer__legal muted">© {{ year }} {{ site.name }} · {{ site.region }}</p>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  border-top: 1px solid var(--c-line);
  padding-block: var(--space-7);
}

.footer__inner {
  display: grid;
  gap: var(--space-5);
  grid-template-columns: 1fr auto;
  align-items: center;
}

.footer__brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.footer__brand img {
  width: 40px;
  height: auto;
}

.footer__nav {
  display: flex;
  gap: var(--space-5);
  font-size: var(--fs-small);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--c-text-muted);
}

.footer__nav a:hover {
  color: var(--c-text);
}

.footer__legal {
  grid-column: 1 / -1;
  font-size: var(--fs-small);
}

@media (max-width: 640px) {
  .footer__inner {
    grid-template-columns: 1fr;
  }
}
</style>
