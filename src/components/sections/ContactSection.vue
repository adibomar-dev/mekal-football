<script setup lang="ts">
import { site } from '@/config/site'
import { vReveal } from '@/directives/reveal'
import crest from '@/assets/mekal-crest.png'
</script>

<template>
    <section class="recruit" aria-labelledby="recruit-title">
        <svg class="recruit__pitch" viewBox="0 0 1440 600" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
            <line x1="0" y1="0" x2="1440" y2="0" />
            <circle cx="1180" cy="300" r="210" />
            <circle cx="1180" cy="300" r="4" />
            <line x1="1180" y1="0" x2="1180" y2="600" />
        </svg>
        <img class="recruit__crest" :src="crest" alt="" width="437" height="457" aria-hidden="true" />

        <div class="container recruit__inner">
            <div class="recruit__main">
                <p v-reveal data-reveal="lift" class="eyebrow">There's always room for one more.</p>
                <h2 id="recruit-title" class="display recruit__headline">
                    <span class="recruit__line"><span v-reveal="80" data-reveal="line">Next match.</span></span>
                    <span class="recruit__line"><span v-reveal="200" data-reveal="line" class="accent">Your name?</span></span>
                </h2>
                <p v-reveal="300" data-reveal="lift" class="recruit__dek">Good football or bad football, you're welcome here. Come for a game and see what Mekal is all about.</p>
                <a v-reveal="380" data-reveal="lift" class="btn btn--primary recruit__cta" :href="site.instagramUrl" target="_blank" rel="noopener">
                    Become a Mekalista
                    <span aria-hidden="true">→</span>
                </a>
            </div>

            <aside v-reveal="240" data-reveal="lift" class="recruit__aside" aria-labelledby="recruit-sponsor">
                <h3 id="recruit-sponsor" class="recruit__aside-title">Want to back the crew?</h3>
                <p class="recruit__aside-body">Sponsorships, partnerships and collabs.</p>
                <a class="recruit__link" :href="site.instagramUrl" target="_blank" rel="noopener">
                    Let's talk
                    <span aria-hidden="true">→</span>
                </a>
            </aside>
        </div>
    </section>
</template>

<style scoped>
.recruit {
    position: relative;
    overflow: hidden;
    isolation: isolate;
    padding-block: var(--space-8) var(--space-4);
}

.recruit__pitch {
    position: absolute;
    inset: 0;
    z-index: -1;
    width: 100%;
    height: 100%;
    stroke: rgb(248 250 252 / 0.06);
    stroke-width: 1.5;
    pointer-events: none;
}

.recruit__crest {
    position: absolute;
    right: -6%;
    top: 50%;
    z-index: -1;
    width: min(560px, 46vw);
    height: auto;
    translate: 0 -50%;
    filter: grayscale(1);
    opacity: 0.06;
    pointer-events: none;
}

.recruit__inner {
    display: grid;
    grid-template-columns: minmax(0, 8fr) minmax(0, 4fr);
    gap: var(--space-7);
    align-items: end;
}

.recruit__main {
    display: grid;
    justify-items: start;
    gap: var(--space-4);
}

.recruit__headline {
    display: grid;
}

.recruit__line {
    display: block;
    overflow: hidden;
    padding-block: 0.04em;
}

.recruit__line > span {
    display: block;
}

.recruit__dek {
    max-width: 46ch;
    font-size: var(--fs-lead);
    line-height: 1.55;
    color: color-mix(in srgb, var(--c-text) 68%, var(--c-text-muted));
}

.recruit__cta {
    margin-top: var(--space-3);
    padding: 16px 26px;
    font-size: var(--fs-body);
}

.recruit__cta span {
    transition: translate var(--dur-fast) var(--ease-out);
}

.recruit__cta:hover span {
    translate: 3px 0;
}

.recruit__aside {
    display: grid;
    justify-items: start;
    gap: var(--space-2);
    padding-left: var(--space-5);
    border-left: 1px solid var(--c-line-strong);
}

.recruit__aside-title {
    font-size: var(--fs-h3);
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    line-height: 1.05;
    text-transform: uppercase;
}

.recruit__aside-body {
    font-size: var(--fs-body);
    color: var(--c-text-muted);
}

.recruit__link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-2);
    padding-bottom: 3px;
    border-bottom: 1px solid rgb(245 163 11 / 0.5);
    font-size: var(--fs-small);
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--c-accent);
    transition: border-color var(--dur-fast);
}

.recruit__link:hover {
    border-color: var(--c-accent);
}

.recruit__link span {
    transition: translate var(--dur-fast) var(--ease-out);
}

.recruit__link:hover span {
    translate: 3px 0;
}

@media (max-width: 860px) {
    .recruit {
        padding-block: var(--space-7) var(--space-2);
    }

    .recruit__inner {
        grid-template-columns: 1fr;
        gap: var(--space-6);
    }

    .recruit__crest {
        right: -30%;
        width: 90vw;
    }

    .recruit__cta {
        width: 100%;
        justify-content: center;
    }
}
</style>
