<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import { PLAYSTYLE_CATEGORIES, PLAYSTYLE_CATEGORY_LABELS, PLAYSTYLE_SELECTION, type PlaystyleCategory, type PlaystyleId } from '@/constants/playstyles'
import { getPlaystyleById, getPlaystylesByCategory, isValidPlaystyleId } from '@/utils/playerMetadata'

const props = withDefaults(defineProps<{ modelValue: readonly string[] | null | undefined; max?: number | null; recommendedMin?: number; recommendedMax?: number }>(), {
    max: PLAYSTYLE_SELECTION.max,
    recommendedMin: PLAYSTYLE_SELECTION.recommendedMin,
    recommendedMax: PLAYSTYLE_SELECTION.recommendedMax
})

const emit = defineEmits<{ 'update:modelValue': [value: PlaystyleId[]] }>()

const uid = useId()
const query = ref('')
const category = ref<PlaystyleCategory | 'all'>('all')

const selected = computed(() => [...new Set(props.modelValue ?? [])])
const validSelected = computed(() => selected.value.filter(isValidPlaystyleId))
const selectedSet = computed(() => new Set(selected.value))
const count = computed(() => validSelected.value.length)
const atLimit = computed(() => props.max !== null && count.value >= props.max)

const groups = computed(() => {
    const needle = query.value.trim().toLowerCase()
    return PLAYSTYLE_CATEGORIES.filter((id) => category.value === 'all' || category.value === id)
        .map((id) => ({ id, label: PLAYSTYLE_CATEGORY_LABELS[id], items: getPlaystylesByCategory(id).filter((playstyle) => !needle || playstyle.name.toLowerCase().includes(needle)) }))
        .filter((group) => group.items.length)
})

const guidance = computed(() => {
    if (atLimit.value) return { tone: 'limit', text: `Limit of ${props.max} reached. Remove one to add another.` }
    if (count.value === 0) return { tone: 'muted', text: `No playstyles yet. ${props.recommendedMin}–${props.recommendedMax} gives a player a clear identity.` }
    if (count.value < props.recommendedMin) return { tone: 'muted', text: `${props.recommendedMin}–${props.recommendedMax} recommended.` }
    if (count.value <= props.recommendedMax) return { tone: 'good', text: 'Good balance.' }
    return { tone: 'warn', text: `More than ${props.recommendedMax} can blur a player's identity.` }
})

const commit = (ids: string[]) => emit('update:modelValue', [...new Set(ids)].filter(isValidPlaystyleId))

const toggle = (id: PlaystyleId) => {
    if (selectedSet.value.has(id)) return commit(selected.value.filter((current) => current !== id))
    if (atLimit.value) return
    commit([...selected.value, id])
}

const remove = (id: string) => commit(selected.value.filter((current) => current !== id))

const clearAll = () => commit([])
</script>

<template>
    <div class="selector">
        <div class="selector__summary">
            <p class="selector__count" aria-live="polite">
                <span class="num">{{ count }}</span> selected<template v-if="max !== null"> of {{ max }}</template>
                <span class="selector__guidance" :class="`is-${guidance.tone}`">{{ guidance.text }}</span>
            </p>
            <button v-if="selected.length" class="selector__clear" type="button" @click="clearAll">Clear all</button>
        </div>

        <ul v-if="selected.length" class="selector__tags" aria-label="Selected playstyles">
            <li v-for="id in selected" :key="id" class="selector__tag" :class="{ 'is-unknown': !isValidPlaystyleId(id) }">
                <PlaystyleIcon :id="id" :size="22" show-name :tooltip="false" />
                <button type="button" class="selector__remove" :aria-label="`Remove ${getPlaystyleById(id)?.name ?? id}`" @click="remove(id)">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                </button>
            </li>
        </ul>

        <label class="selector__search">
            <span class="sr-only">Search playstyles</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
            </svg>
            <input v-model="query" type="search" placeholder="Search playstyles..." autocomplete="off" spellcheck="false" />
        </label>

        <div class="selector__filters" role="group" aria-label="Filter by category">
            <button type="button" class="selector__filter" :aria-pressed="category === 'all'" @click="category = 'all'">All</button>
            <button v-for="id in PLAYSTYLE_CATEGORIES" :key="id" type="button" class="selector__filter" :aria-pressed="category === id" @click="category = id">{{ PLAYSTYLE_CATEGORY_LABELS[id] }}</button>
        </div>

        <div class="selector__groups">
            <fieldset v-for="group in groups" :key="group.id" class="selector__group">
                <legend class="selector__legend">{{ group.label }}</legend>
                <label
                    v-for="playstyle in group.items"
                    :key="playstyle.id"
                    class="selector__option"
                    :title="playstyle.description"
                    :class="{ 'is-selected': selectedSet.has(playstyle.id), 'is-disabled': atLimit && !selectedSet.has(playstyle.id) }"
                >
                    <input
                        type="checkbox"
                        class="sr-only"
                        :checked="selectedSet.has(playstyle.id)"
                        :disabled="atLimit && !selectedSet.has(playstyle.id)"
                        :aria-describedby="`${uid}-${playstyle.id}`"
                        @change="toggle(playstyle.id)"
                    />
                    <PlaystyleIcon :id="playstyle.id" :size="48" :tooltip="false" />
                    <span class="selector__name">{{ playstyle.name }}</span>
                    <span :id="`${uid}-${playstyle.id}`" class="sr-only">{{ playstyle.description }}</span>
                    <span class="selector__check" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </span>
                </label>
            </fieldset>
            <p v-if="!groups.length" class="selector__empty">No playstyles match that.</p>
        </div>
    </div>
</template>

<style scoped>
.selector {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
}

.selector__summary {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
}

.selector__count {
    display: flex;
    flex-wrap: wrap;
    gap: 4px var(--space-2);
    font-size: var(--fs-small);
    font-weight: 650;
}

.selector__guidance {
    font-weight: 500;
    color: var(--c-text-muted);
}

.selector__guidance.is-good { color: #34d399; }
.selector__guidance.is-warn { color: var(--c-accent); }
.selector__guidance.is-limit { color: #e07a6f; }

.selector__clear {
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.selector__clear:hover {
    color: var(--c-text);
}

.selector__tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
}

.selector__tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 36px;
    padding: 4px 4px 4px 6px;
    border: 1px solid rgb(245 163 11 / 0.4);
    border-radius: 999px;
    background: rgb(245 163 11 / 0.06);
}

.selector__tag.is-unknown {
    border-color: var(--c-line-strong);
    background: none;
}

.selector__remove {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.selector__remove:hover {
    background: rgb(248 250 252 / 0.06);
    color: var(--c-text);
}

.selector__remove svg {
    width: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.selector__search {
    display: flex;
    align-items: center;
    border-bottom: 1px solid var(--c-line-strong);
}

.selector__search:focus-within {
    border-color: var(--c-accent);
}

.selector__search svg {
    width: 16px;
    flex: none;
    fill: none;
    stroke: var(--c-text-muted);
    stroke-width: 1.8;
    stroke-linecap: round;
}

.selector__search input {
    width: 100%;
    padding: 10px 0 10px var(--space-2);
    border: 0;
    background: transparent;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
}

.selector__search input:focus {
    outline: none;
}

.selector__filters {
    display: flex;
    gap: var(--space-2);
    overflow-x: auto;
    scrollbar-width: none;
}

.selector__filter {
    flex: none;
    min-height: 34px;
    padding: 6px 12px;
    border: 1px solid var(--c-line-strong);
    border-radius: 999px;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: 0.04em;
    cursor: pointer;
}

.selector__filter[aria-pressed='true'] {
    border-color: var(--c-accent);
    color: var(--c-accent);
}

.selector__groups {
    display: grid;
    gap: var(--space-5);
}

.selector__group {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;
}

.selector__legend {
    margin-bottom: var(--space-2);
    padding: 0;
    font-size: var(--fs-label);
    font-weight: 650;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.selector__option {
    position: relative;
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 6px;
    min-height: 104px;
    padding: var(--space-3) 4px var(--space-2);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    text-align: center;
    cursor: pointer;
    transition: border-color var(--dur-fast), background var(--dur-fast);
}

.selector__option:hover {
    border-color: var(--c-line-strong);
}

.selector__option:focus-within {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.selector__option.is-selected {
    border-color: var(--c-accent);
    background: rgb(245 163 11 / 0.06);
}

.selector__option.is-disabled {
    cursor: not-allowed;
    opacity: 0.4;
}

.selector__name {
    font-size: var(--fs-label);
    font-weight: 650;
    line-height: 1.2;
}

.selector__check {
    position: absolute;
    top: 5px;
    right: 5px;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    color: transparent;
}

.is-selected .selector__check {
    background: var(--c-accent);
    color: var(--c-canvas);
}

.selector__check svg {
    width: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
}

@media (prefers-reduced-motion: reduce) {
    .selector__option {
        transition: none;
    }
}

.selector__empty {
    padding-block: var(--space-5);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
    text-align: center;
}
</style>
