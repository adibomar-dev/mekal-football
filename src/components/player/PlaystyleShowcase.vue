<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import { PLAYSTYLE_CATEGORY_LABELS } from '@/constants/playstyles'
import { getPlayerPlaystyles } from '@/utils/playerMetadata'

const props = defineProps<{ traits: readonly string[] | null | undefined }>()

const uid = useId()
const playstyles = computed(() => getPlayerPlaystyles(props.traits))
const selectedId = ref<string | null>(null)

const featured = computed(() => playstyles.value.find((playstyle) => playstyle.id === selectedId.value) ?? playstyles.value[0] ?? null)
const position = computed(() => (featured.value ? playstyles.value.indexOf(featured.value) + 1 : 0))

watch(playstyles, () => (selectedId.value = null))

const onKeydown = (event: KeyboardEvent, index: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = playstyles.value[(index + step + playstyles.value.length) % playstyles.value.length]!
    selectedId.value = next.id
    ;(event.currentTarget as HTMLElement).parentElement?.parentElement?.querySelector<HTMLElement>(`[data-playstyle="${next.id}"]`)?.focus()
}
</script>

<template>
    <div v-if="featured" class="showcase">
        <div :id="`${uid}-panel`" class="showcase__stage" role="tabpanel" :aria-label="featured.name">
            <span class="showcase__index num" aria-hidden="true">{{ String(position).padStart(2, '0') }}</span>
            <Transition name="ability" mode="out-in">
                <div :key="featured.id" class="showcase__feature">
                    <PlaystyleIcon :id="featured.id" :size="148" :tooltip="false" class="showcase__icon" />
                    <div class="showcase__copy">
                        <p class="showcase__category">{{ PLAYSTYLE_CATEGORY_LABELS[featured.category] }}</p>
                        <h3 class="showcase__name">{{ featured.name }}</h3>
                        <p class="showcase__text">{{ featured.description }}</p>
                    </div>
                </div>
            </Transition>
        </div>

        <div v-if="playstyles.length > 1" class="showcase__selector" role="tablist" aria-label="Choose a playstyle">
            <button
                v-for="(playstyle, index) in playstyles"
                :key="playstyle.id"
                class="showcase__option"
                :class="{ 'is-selected': playstyle.id === featured.id }"
                type="button"
                role="tab"
                :data-playstyle="playstyle.id"
                :aria-selected="playstyle.id === featured.id"
                :aria-controls="`${uid}-panel`"
                :tabindex="playstyle.id === featured.id ? 0 : -1"
                @click="selectedId = playstyle.id"
                @keydown="onKeydown($event, index)"
            >
                <PlaystyleIcon :id="playstyle.id" :size="40" :tooltip="false" />
                <span class="showcase__option-name">{{ playstyle.name }}</span>
            </button>
        </div>
    </div>
</template>

<style scoped>
.showcase {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 300px);
    align-items: center;
    gap: var(--space-6) clamp(32px, 5vw, 72px);
}

.showcase__stage {
    position: relative;
    isolation: isolate;
    min-height: 180px;
}

.showcase__index {
    position: absolute;
    top: 50%;
    right: 0;
    z-index: -1;
    translate: 0 -50%;
    font-size: clamp(6rem, 4rem + 6vw, 10rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    color: transparent;
    -webkit-text-stroke: 1.5px rgb(245 163 11 / 0.18);
    user-select: none;
}

.showcase__feature {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: clamp(20px, 3vw, 40px);
}

.showcase__icon :deep(.playstyle__icon),
.showcase__icon :deep(.playstyle__fallback) {
    width: clamp(104px, 9vw + 40px, 148px);
    height: clamp(104px, 9vw + 40px, 148px);
}

.showcase__copy {
    display: grid;
    gap: 6px;
    max-width: 420px;
}

.showcase__category {
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-accent);
}

.showcase__name {
    font-size: clamp(2rem, 1.5rem + 1.6vw, 3rem);
    font-stretch: 62%;
    font-weight: 900;
    line-height: 0.95;
    text-transform: uppercase;
}

.showcase__text {
    font-size: var(--fs-body);
    line-height: 1.5;
    color: var(--c-text-muted);
}

.showcase__selector {
    display: grid;
    gap: 2px;
    padding-left: var(--space-4);
    border-left: 1px solid var(--c-line);
}

.showcase__option {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 52px;
    padding: 6px var(--space-3);
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    transition: color var(--dur-fast), background var(--dur-fast);
    -webkit-tap-highlight-color: transparent;
}

.showcase__option::before {
    content: '';
    position: absolute;
    left: calc(var(--space-4) * -1 - 1px);
    top: 10px;
    bottom: 10px;
    width: 2px;
    background: var(--c-accent);
    transform: scaleY(0);
    transition: transform 220ms var(--ease-out);
}

.showcase__option :deep(.playstyle__icon) {
    opacity: 0.55;
    transition: opacity var(--dur-fast);
}

.showcase__option.is-selected {
    color: var(--c-text);
    background: rgb(245 163 11 / 0.06);
}

.showcase__option.is-selected::before {
    transform: scaleY(1);
}

.showcase__option.is-selected :deep(.playstyle__icon),
.showcase__option:hover :deep(.playstyle__icon) {
    opacity: 1;
}

.showcase__option:hover {
    color: var(--c-text);
}

.showcase__option:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: -2px;
}

.ability-enter-active,
.ability-leave-active {
    transition: opacity 200ms var(--ease-out), transform 260ms var(--ease-out);
}

.ability-enter-from {
    opacity: 0;
    transform: translateY(10px);
}

.ability-leave-to {
    opacity: 0;
    transform: translateY(-6px);
}

@media (max-width: 760px) {
    .showcase {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-5);
    }

    .showcase__stage {
        min-height: 0;
    }

    .showcase__feature {
        grid-template-columns: auto minmax(0, 1fr);
        align-items: start;
    }

    .showcase__icon :deep(.playstyle__icon),
    .showcase__icon :deep(.playstyle__fallback) {
        width: 88px;
        height: 88px;
    }

    .showcase__index {
        top: 0;
        translate: 0 -20%;
        font-size: 5.5rem;
    }

    .showcase__selector {
        display: flex;
        gap: var(--space-2);
        flex-wrap: wrap;
        padding: 0;
        border-left: 0;
    }

    .showcase__option {
        flex: none;
        flex-direction: column;
        justify-content: center;
        gap: 4px;
        width: 76px;
        min-height: 76px;
        padding: 6px 4px;
        text-align: center;
        font-size: 0.6875rem;
        line-height: 1.2;
    }

    .showcase__option::before {
        left: 18px;
        right: 18px;
        top: auto;
        bottom: 0;
        width: auto;
        height: 2px;
        transform: scaleX(0);
    }

    .showcase__option.is-selected::before {
        transform: scaleX(1);
    }
}

@media (prefers-reduced-motion: reduce) {
    .ability-enter-active,
    .ability-leave-active,
    .showcase__option::before {
        transition: none;
    }
}
</style>
