<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const panelId = `ratings-info-${useId()}`

const close = () => {
    open.value = false
}

const toggle = () => {
    open.value = !open.value
}

const onPointerDown = (event: PointerEvent) => {
    if (!root.value?.contains(event.target as Node)) close()
}

const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close()
}

const bind = (active: boolean) => {
    if (active) {
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('keydown', onKeydown)
        return
    }
    document.removeEventListener('pointerdown', onPointerDown)
    document.removeEventListener('keydown', onKeydown)
}

watch(open, bind)

onBeforeUnmount(() => bind(false))
</script>

<template>
    <div ref="root" class="info">
        <button class="info__trigger" type="button" :aria-expanded="open" :aria-controls="panelId" @click="toggle">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 7.6v.4" />
            </svg>
            <span>How ratings work</span>
        </button>

        <div v-show="open" :id="panelId" class="info__panel" role="region" aria-label="How ratings work">
            <p class="info__title">How ratings work<span class="accent">.</span></p>
            <ul class="info__list">
                <li>OVR blends a player's six attributes, weighted by position.</li>
                <li>Strikers lean on shooting and pace. Centre-backs on defending and physicality. Midfielders on passing and dribbling.</li>
                <li>Hitting 90+ in a position's key attributes earns a small bonus.</li>
                <li>Keepers are rated on their own six: DIV, HAN, KIC, REF, SPD and POS.</li>
            </ul>
        </div>
    </div>
</template>

<style scoped>
.info {
    position: relative;
}

.info__trigger {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: 5px 0;
    border: 0;
    background: none;
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--c-text-muted);
    cursor: pointer;
    white-space: nowrap;
    transition: color var(--dur-fast);
}

.info__trigger:hover,
.info__trigger[aria-expanded='true'] {
    color: var(--c-text);
}

.info__trigger svg {
    width: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
}

.info__panel {
    position: absolute;
    top: calc(100% + var(--space-2));
    right: 0;
    z-index: 30;
    width: min(340px, calc(100vw - var(--gutter) * 2));
    padding: var(--space-5);
    border: 1px solid var(--c-line-strong);
    border-top: 2px solid var(--c-accent);
    background: var(--c-surface);
}

.info__title {
    font-size: var(--fs-h3);
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    line-height: 1;
    text-transform: uppercase;
}

.info__list {
    display: grid;
    gap: var(--space-2);
    margin: var(--space-3) 0 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-small);
    line-height: 1.5;
    color: color-mix(in srgb, var(--c-text) 70%, var(--c-text-muted));
}

.info__list li {
    position: relative;
    padding-left: var(--space-4);
}

.info__list li::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.6em;
    width: 6px;
    height: 1px;
    background: var(--c-accent);
}
</style>
