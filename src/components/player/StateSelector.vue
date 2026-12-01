<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import StateFlag from '@/components/player/StateFlag.vue'
import { STATE_TYPES, STATE_TYPE_LABELS, type StateId } from '@/constants/malaysian-states'
import { getStateById, getStatesByType } from '@/utils/playerMetadata'

const props = withDefaults(defineProps<{ modelValue: string | null | undefined; placeholder?: string; label?: string }>(), {
    placeholder: 'Select state of origin',
    label: 'State of origin'
})

const emit = defineEmits<{ 'update:modelValue': [value: StateId | null] }>()

const uid = useId()
const listId = `${uid}-list`
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const search = ref<HTMLInputElement | null>(null)
const open = ref(false)
const query = ref('')
const activeIndex = ref(0)

const selected = computed(() => getStateById(props.modelValue))

const groups = computed(() => {
    const needle = query.value.trim().toLowerCase()
    return STATE_TYPES.map((type) => ({ type, label: STATE_TYPE_LABELS[type], items: getStatesByType(type).filter((state) => !needle || state.name.toLowerCase().includes(needle)) })).filter((group) => group.items.length)
})

const options = computed(() => groups.value.flatMap((group) => group.items))
const activeId = computed(() => options.value[activeIndex.value]?.id ?? null)
const optionId = (id: string) => `${uid}-${id}`

const onOutside = (event: PointerEvent) => {
    if (root.value && !root.value.contains(event.target as Node)) close(false)
}

const show = () => {
    open.value = true
    query.value = ''
    const current = options.value.findIndex((state) => state.id === props.modelValue)
    activeIndex.value = Math.max(0, current)
    nextTick(() => search.value?.focus())
}

const close = (refocus = true) => {
    open.value = false
    if (refocus) trigger.value?.focus()
}

const choose = (id: StateId) => {
    emit('update:modelValue', id)
    close()
}

const clear = () => {
    emit('update:modelValue', null)
    trigger.value?.focus()
}

const scrollActive = () => nextTick(() => document.getElementById(optionId(activeId.value ?? ''))?.scrollIntoView({ block: 'nearest' }))

const move = (step: number) => {
    if (!options.value.length) return
    activeIndex.value = (activeIndex.value + step + options.value.length) % options.value.length
    scrollActive()
}

const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') move(1)
    else if (event.key === 'ArrowUp') move(-1)
    else if (event.key === 'Home') activeIndex.value = 0
    else if (event.key === 'End') activeIndex.value = Math.max(0, options.value.length - 1)
    else if (event.key === 'Enter' && activeId.value) choose(activeId.value)
    else if (event.key === 'Escape') close()
    else if (event.key === 'Tab') close(false)
    else return
    event.preventDefault()
}

watch(query, () => (activeIndex.value = 0))

watch(open, (isOpen) => {
    if (isOpen) document.addEventListener('pointerdown', onOutside)
    else document.removeEventListener('pointerdown', onOutside)
})

onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<template>
    <div ref="root" class="state-select" :class="{ 'is-open': open }">
        <div class="state-select__control">
            <button
                ref="trigger"
                type="button"
                class="state-select__trigger"
                aria-haspopup="listbox"
                :aria-expanded="open"
                :aria-label="`${label}: ${selected ? selected.name : 'not set'}`"
                @click="open ? close() : show()"
                @keydown.down.prevent="show"
            >
                <StateFlag v-if="selected" :id="selected.id" :height="16" show-name />
                <span v-else class="state-select__placeholder">{{ placeholder }}</span>
                <svg class="state-select__chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
            </button>
            <button v-if="modelValue" type="button" class="state-select__clear" :aria-label="`Clear ${label.toLowerCase()}`" @click="clear">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
            </button>
        </div>

        <div v-if="open" class="state-select__panel">
            <input
                ref="search"
                v-model="query"
                class="state-select__search"
                type="search"
                role="combobox"
                placeholder="Search states..."
                autocomplete="off"
                spellcheck="false"
                aria-autocomplete="list"
                aria-expanded="true"
                :aria-controls="listId"
                :aria-activedescendant="activeId ? optionId(activeId) : undefined"
                :aria-label="`Search ${label.toLowerCase()}`"
                @keydown="onKeydown"
            />
            <ul :id="listId" class="state-select__list" role="listbox" :aria-label="label">
                <template v-for="group in groups" :key="group.type">
                    <li class="state-select__group" role="presentation">{{ group.label }}</li>
                    <li
                        v-for="state in group.items"
                        :id="optionId(state.id)"
                        :key="state.id"
                        class="state-select__option"
                        :class="{ 'is-active': state.id === activeId, 'is-selected': state.id === modelValue }"
                        role="option"
                        :aria-selected="state.id === modelValue"
                        @pointerenter="activeIndex = options.indexOf(state)"
                        @mousedown.prevent
                        @click="choose(state.id)"
                    >
                        <StateFlag :id="state.id" :height="14" show-name />
                        <svg v-if="state.id === modelValue" class="state-select__tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </li>
                </template>
                <li v-if="!options.length" class="state-select__empty" role="presentation">No state matches that.</li>
            </ul>
        </div>
    </div>
</template>

<style scoped>
.state-select {
    position: relative;
    min-width: 0;
}

.state-select__control {
    display: flex;
    align-items: stretch;
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    transition: border-color var(--dur-fast);
}

.is-open .state-select__control,
.state-select__control:focus-within {
    border-color: var(--c-accent);
}

.state-select__trigger {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    min-height: 44px;
    padding: 0 var(--space-3);
    border: 0;
    background: none;
    color: var(--c-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.state-select__trigger:focus-visible {
    outline: none;
}

.state-select__placeholder {
    flex: 1;
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.state-select__trigger :deep(.flag) {
    flex: 1;
}

.state-select__chevron,
.state-select__clear svg,
.state-select__tick {
    width: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.state-select__chevron {
    color: var(--c-text-muted);
    transition: transform var(--dur-fast);
}

.is-open .state-select__chevron {
    transform: rotate(180deg);
}

.state-select__clear {
    display: grid;
    place-items: center;
    width: 44px;
    border: 0;
    border-left: 1px solid var(--c-line);
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.state-select__clear:hover {
    color: var(--c-text);
}

.state-select__panel {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 20;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    max-height: min(360px, 60svh);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    box-shadow: 0 18px 40px rgb(0 0 0 / 0.45);
}

.state-select__search {
    margin: var(--space-2);
    padding: 10px var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    background: var(--c-canvas);
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
}

.state-select__search:focus {
    border-color: var(--c-accent);
    outline: none;
}

.state-select__list {
    margin: 0;
    padding: 0 0 var(--space-2);
    overflow-y: auto;
    overscroll-behavior: contain;
    list-style: none;
}

.state-select__group {
    padding: var(--space-3) var(--space-3) var(--space-1);
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-faint);
}

.state-select__option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: 44px;
    padding: 0 var(--space-3);
    cursor: pointer;
}

.state-select__option.is-active {
    background: rgb(248 250 252 / 0.05);
}

.state-select__option.is-selected {
    color: var(--c-accent);
}

.state-select__tick {
    color: var(--c-accent);
}

.state-select__empty {
    padding: var(--space-4) var(--space-3);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}
</style>
