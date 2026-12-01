<script setup lang="ts">
import { usePageLoader } from '@/composables/usePageLoader'
import crest from '@/assets/mekal-crest.png'

const { visible } = usePageLoader()
</script>

<template>
    <Transition name="loader">
        <div v-if="visible" class="loader" role="status" aria-label="Loading page">
            <img :src="crest" alt="" width="437" height="457" />
            <span class="loader__bar" />
        </div>
    </Transition>
</template>

<style scoped>
.loader {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 20px;
    background: var(--c-canvas);
}

.loader img {
    width: 64px;
    height: auto;
}

.loader__bar {
    position: relative;
    width: 120px;
    height: 2px;
    overflow: hidden;
    background: rgb(248 250 252 / 0.1);
}

.loader__bar::after {
    content: '';
    position: absolute;
    inset: 0;
    width: 40%;
    background: var(--c-accent);
    animation: loader-bar 1s ease-in-out infinite;
}

@keyframes loader-bar {
    from { transform: translateX(-100%); }
    to { transform: translateX(250%); }
}

.loader-leave-active {
    transition: opacity 240ms ease;
}

.loader-leave-to {
    opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
    .loader__bar::after {
        animation: none;
    }

    .loader-leave-active {
        transition: none;
    }
}
</style>
