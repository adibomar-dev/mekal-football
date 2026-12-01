<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getStateById, getStateFlag } from '@/utils/playerMetadata'

const props = withDefaults(defineProps<{ id: string | null | undefined; height?: number; showName?: boolean }>(), {
    height: 16,
    showName: false
})

const failed = ref(false)

const state = computed(() => getStateById(props.id))
const flag = computed(() => (failed.value ? null : getStateFlag(props.id)))
const label = computed(() => (state.value ? state.value.name : 'Unknown state'))
const abbreviation = computed(() => (state.value ? state.value.name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase() : '?'))

watch(() => props.id, () => (failed.value = false))
</script>

<template>
    <span class="flag" :class="{ 'is-unknown': !state }" :style="{ '--flag-height': `${height}px` }">
        <img v-if="flag" class="flag__image" :src="flag" :alt="showName ? '' : `Flag of ${label}`" :width="height * 2" :height="height" loading="lazy" decoding="async" @error="failed = true" />
        <span v-else class="flag__fallback" :role="showName ? undefined : 'img'" :aria-label="showName ? undefined : label" :aria-hidden="showName ? 'true' : undefined">{{ abbreviation }}</span>
        <span v-if="showName" class="flag__name">{{ label }}</span>
    </span>
</template>

<style scoped>
.flag {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    vertical-align: middle;
}

.flag__image {
    flex: none;
    width: auto;
    height: var(--flag-height);
    border-radius: 2px;
    box-shadow: 0 0 0 1px var(--c-line);
}

.flag__fallback {
    flex: none;
    display: grid;
    place-items: center;
    width: calc(var(--flag-height) * 2);
    height: var(--flag-height);
    border: 1px solid var(--c-line-strong);
    border-radius: 2px;
    background: var(--c-surface-raised);
    color: var(--c-text-muted);
    font-size: max(8px, calc(var(--flag-height) * 0.5));
    font-weight: 750;
    line-height: 1;
}

.flag__name {
    overflow: hidden;
    font-size: var(--fs-small);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.is-unknown .flag__name {
    color: var(--c-text-faint);
}
</style>
