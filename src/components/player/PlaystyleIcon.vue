<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getPlaystyleById, getPlaystyleIcon } from '@/utils/playerMetadata'

const props = withDefaults(defineProps<{ id: string; size?: number; showName?: boolean; showDescription?: boolean; tooltip?: boolean }>(), {
    size: 40,
    showName: false,
    showDescription: false,
    tooltip: true
})

const failed = ref(false)

const playstyle = computed(() => getPlaystyleById(props.id))
const icon = computed(() => (failed.value ? null : getPlaystyleIcon(props.id)))
const label = computed(() => playstyle.value?.name ?? 'Unknown playstyle')
const initials = computed(() => (playstyle.value ? playstyle.value.name.split(/[\s-]+/).filter((word) => /^[A-Z]/.test(word)).slice(0, 2).map((word) => word[0]).join('') : '?'))
const title = computed(() => (props.tooltip && playstyle.value ? `${playstyle.value.name}: ${playstyle.value.description}` : undefined))

watch(() => props.id, () => (failed.value = false))
</script>

<template>
    <span class="playstyle" :class="{ 'is-unknown': !playstyle }" :style="{ '--size': `${size}px` }" :title="title">
        <img v-if="icon" class="playstyle__icon" :src="icon" :alt="showName ? '' : label" :width="size" :height="size" loading="lazy" decoding="async" @error="failed = true" />
        <span v-else class="playstyle__fallback" :role="showName ? undefined : 'img'" :aria-label="showName ? undefined : label" :aria-hidden="showName ? 'true' : undefined">{{ initials }}</span>
        <span v-if="showName" class="playstyle__text">
            <span class="playstyle__name">{{ label }}</span>
            <span v-if="showDescription && playstyle" class="playstyle__description">{{ playstyle.description }}</span>
        </span>
    </span>
</template>

<style scoped>
.playstyle {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    vertical-align: middle;
}

.playstyle__icon,
.playstyle__fallback {
    flex: none;
    width: var(--size);
    height: var(--size);
}

.playstyle__icon {
    object-fit: contain;
}

.playstyle__fallback {
    display: grid;
    place-items: center;
    border: 1px solid rgb(245 163 11 / 0.45);
    border-radius: 50%;
    background: var(--c-surface-raised);
    color: var(--c-accent);
    font-size: calc(var(--size) * 0.36);
    font-weight: 800;
    letter-spacing: 0.02em;
    line-height: 1;
}

.is-unknown .playstyle__fallback {
    border-color: var(--c-line-strong);
    color: var(--c-text-faint);
}

.playstyle__text {
    display: grid;
    gap: 1px;
    min-width: 0;
}

.playstyle__name {
    font-size: var(--fs-small);
    font-weight: 650;
}

.is-unknown .playstyle__name {
    color: var(--c-text-faint);
}

.playstyle__description {
    font-size: var(--fs-label);
    color: var(--c-text-muted);
}
</style>
