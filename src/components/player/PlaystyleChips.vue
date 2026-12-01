<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import { getPlayerPlaystyles, getPlaystyleById } from '@/utils/playerMetadata'

const props = withDefaults(defineProps<{ traits: readonly string[] | null | undefined; size?: number; limit?: number }>(), { size: 36, limit: Number.POSITIVE_INFINITY })

const POPOVER_WIDTH = 260

const uid = useId()
const root = ref<HTMLElement | null>(null)
const preview = ref<string | null>(null)
const pinned = ref<string | null>(null)
const placement = ref({ left: 0, top: 0, arrow: 0, width: POPOVER_WIDTH, below: false })
const expanded = ref(false)

const playstyles = computed(() => getPlayerPlaystyles(props.traits))
const visible = computed(() => (expanded.value ? playstyles.value : playstyles.value.slice(0, props.limit)))
const hidden = computed(() => playstyles.value.length - visible.value.length)
const shownId = computed(() => preview.value ?? pinned.value)
const shown = computed(() => getPlaystyleById(shownId.value))

const place = () => {
    const container = root.value
    const button = container?.querySelector<HTMLElement>(`[data-playstyle="${shownId.value}"]`)
    if (!container || !button) return
    const anchor = button.getBoundingClientRect()
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - 32)
    const center = anchor.left + anchor.width / 2
    const left = Math.min(Math.max(center - width / 2, 16), window.innerWidth - 16 - width)
    const below = anchor.top < 140
    placement.value = { left, top: below ? anchor.bottom + 10 : anchor.top - 10, arrow: center - left, width, below }
}

const toggle = (id: string) => {
    pinned.value = pinned.value === id ? null : id
    if (pinned.value === null && preview.value === id) preview.value = null
}

const onPointerEnter = (event: PointerEvent, id: string) => {
    if (event.pointerType === 'mouse') preview.value = id
}

const clearPreview = () => (preview.value = null)

const onDocumentPointer = (event: PointerEvent) => {
    if (pinned.value && !root.value?.contains(event.target as Node)) pinned.value = null
}

const dismiss = () => {
    pinned.value = null
    preview.value = null
}

const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !shownId.value) return
    pinned.value = null
    preview.value = null
}

watch(shownId, (id) => id && nextTick(place))

onMounted(() => {
    document.addEventListener('pointerdown', onDocumentPointer)
    document.addEventListener('keydown', onKeydown)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', dismiss, { capture: true, passive: true })
})

onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onDocumentPointer)
    document.removeEventListener('keydown', onKeydown)
    window.removeEventListener('resize', place)
    window.removeEventListener('scroll', dismiss, { capture: true })
})
</script>

<template>
    <div v-if="playstyles.length" ref="root" class="chips" :style="{ '--chip': `${size}px` }">
        <ul class="chips__list" aria-label="Playstyles" @pointerleave="clearPreview">
            <li v-for="playstyle in visible" :key="playstyle.id">
                <button
                    class="chips__item"
                    :class="{ 'is-active': shownId === playstyle.id }"
                    type="button"
                    :data-playstyle="playstyle.id"
                    :aria-label="playstyle.name"
                    :aria-expanded="shownId === playstyle.id"
                    :aria-describedby="`${uid}-${playstyle.id}`"
                    @pointerenter="onPointerEnter($event, playstyle.id)"
                    @focus="preview = playstyle.id"
                    @blur="clearPreview"
                    @click="toggle(playstyle.id)"
                >
                    <PlaystyleIcon :id="playstyle.id" :size="size" :tooltip="false" />
                </button>
                <span :id="`${uid}-${playstyle.id}`" class="sr-only">{{ playstyle.description }}</span>
            </li>
            <li v-if="hidden > 0 || (expanded && playstyles.length > limit)">
                <button class="chips__more num" type="button" :aria-expanded="expanded" :aria-label="expanded ? 'Show fewer playstyles' : `Show ${hidden} more playstyles`" @click="expanded = !expanded">
                    {{ expanded ? '−' : `+${hidden}` }}
                </button>
            </li>
        </ul>

        <Teleport to="body">
            <Transition name="chip-pop">
                <div
                    v-if="shown"
                    :key="shown.id"
                    class="chips__popover"
                    :class="{ 'is-below': placement.below }"
                    :style="{ left: `${placement.left}px`, top: `${placement.top}px`, width: `${placement.width}px`, '--arrow': `${placement.arrow}px` }"
                    aria-hidden="true"
                >
                    <p class="chips__name">{{ shown.name }}</p>
                    <p class="chips__text">{{ shown.description }}</p>
                </div>
            </Transition>
        </Teleport>
    </div>
</template>

<style scoped>
.chips {
    position: relative;
}

.chips__list {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.chips__item {
    display: grid;
    place-items: center;
    width: calc(var(--chip) + 10px);
    height: calc(var(--chip) + 10px);
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
}

.chips__item :deep(.playstyle__icon) {
    transition: transform 200ms var(--ease-out);
}

.chips__item.is-active :deep(.playstyle__icon) {
    transform: translateY(-2px) scale(1.08);
}

.chips__item:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 1px;
}

.chips__more {
    display: grid;
    place-items: center;
    min-width: calc(var(--chip) + 10px);
    height: calc(var(--chip) + 10px);
    padding: 0 4px;
    border: 0;
    border-radius: 8px;
    background: none;
    font-size: max(0.6875rem, calc(var(--chip) * 0.4));
    font-weight: 800;
    color: var(--c-text-muted);
    cursor: pointer;
}

.chips__more:hover,
.chips__more:focus-visible {
    color: var(--c-accent);
}

.chips__popover {
    position: fixed;
    z-index: 80;
    padding: 10px 14px 12px;
    border: 1px solid rgb(245 163 11 / 0.35);
    border-radius: 10px;
    background: var(--c-surface-raised);
    box-shadow: 0 14px 32px rgb(0 0 0 / 0.5);
    translate: 0 -100%;
    pointer-events: none;
}

.chips__popover.is-below {
    translate: 0 0;
}

.chips__popover.is-below::after {
    top: -6px;
    bottom: auto;
    rotate: 225deg;
}

.chips__popover::after {
    content: '';
    position: absolute;
    bottom: -6px;
    left: var(--arrow);
    width: 10px;
    height: 10px;
    border-right: 1px solid rgb(245 163 11 / 0.35);
    border-bottom: 1px solid rgb(245 163 11 / 0.35);
    background: var(--c-surface-raised);
    translate: -50% 0;
    rotate: 45deg;
}

.chips__name {
    font-size: 1rem;
    font-stretch: var(--font-display-stretch);
    font-weight: var(--font-display-weight);
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--c-accent);
}

.chips__text {
    margin-top: 2px;
    font-size: var(--fs-small);
    line-height: 1.4;
    color: var(--c-text-muted);
}

.chip-pop-enter-active,
.chip-pop-leave-active {
    transition: opacity 160ms var(--ease-out), transform 200ms var(--ease-out);
}

.chip-pop-enter-from,
.chip-pop-leave-to {
    opacity: 0;
    transform: translateY(4px);
}

@media (hover: hover) {
    .chips__item:hover :deep(.playstyle__icon) {
        transform: translateY(-2px) scale(1.08);
    }
}

@media (prefers-reduced-motion: reduce) {
    .chips__item :deep(.playstyle__icon),
    .chip-pop-enter-active,
    .chip-pop-leave-active {
        transition: none;
    }

    .chips__item.is-active :deep(.playstyle__icon),
    .chips__item:hover :deep(.playstyle__icon) {
        transform: none;
    }
}
</style>
