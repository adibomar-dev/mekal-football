<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ open: boolean; context?: string }>()
const emit = defineEmits<{ close: [] }>()

const panel = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null

const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') emit('close')
}

const lock = (active: boolean) => {
    document.documentElement.style.overflow = active ? 'hidden' : ''
    if (active) document.addEventListener('keydown', onKeydown)
    else document.removeEventListener('keydown', onKeydown)
}

watch(() => props.open, (open) => {
    lock(open)
    if (open) {
        returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
        nextTick(() => panel.value?.focus({ preventScroll: true }))
        return
    }
    returnFocus?.focus({ preventScroll: true })
    returnFocus = null
})

onBeforeUnmount(() => lock(false))
</script>

<template>
    <Teleport to="body">
        <Transition name="sheet">
            <div v-if="open" class="sheet" @click.self="emit('close')">
                <div ref="panel" class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
                    <div class="sheet__bar">
                        <div>
                            <h2 id="sheet-title" class="sheet__title">Select player</h2>
                            <p v-if="context" class="sheet__context">{{ context }}</p>
                        </div>
                        <button class="sheet__close" type="button" aria-label="Close" @click="emit('close')">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                        </button>
                    </div>
                    <div class="sheet__body">
                        <slot />
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.sheet {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    align-items: flex-end;
    background: rgb(5 6 8 / 0.6);
}

.sheet__panel {
    width: 100%;
    max-height: min(80svh, 660px);
    display: grid;
    grid-template-rows: auto 1fr;
    border-top: 1px solid var(--c-line-strong);
    border-radius: 8px 8px 0 0;
    background: var(--c-surface);
    outline: none;
}

.sheet__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-2) var(--space-2) var(--gutter);
}

.sheet__title {
    font-size: 1.125rem;
    font-weight: 700;
}

.sheet__context {
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--c-accent);
}

.sheet__close {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.sheet__close svg {
    width: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
}

.sheet__body {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 var(--gutter) calc(var(--space-5) + env(safe-area-inset-bottom));
}

.sheet__body :deep(.pool__controls) {
    background: var(--c-surface);
}

.sheet-enter-active,
.sheet-leave-active {
    transition: opacity 220ms var(--ease-out);
}

.sheet-enter-active .sheet__panel,
.sheet-leave-active .sheet__panel {
    transition: transform 280ms var(--ease-out);
}

.sheet-enter-from,
.sheet-leave-to {
    opacity: 0;
}

.sheet-enter-from .sheet__panel,
.sheet-leave-to .sheet__panel {
    transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
    .sheet-enter-active,
    .sheet-leave-active,
    .sheet-enter-active .sheet__panel,
    .sheet-leave-active .sheet__panel {
        transition: none;
    }
}
</style>
