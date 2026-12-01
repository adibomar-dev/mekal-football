<script setup lang="ts">
import { PRESETS, presetTactics, TACTIC_LABELS, TACTIC_OPTIONS, type PresetId, type TeamTactics } from '@/simulation/tactics'

const props = defineProps<{ modelValue: TeamTactics }>()
const emit = defineEmits<{ 'update:modelValue': [value: TeamTactics] }>()

const keys = Object.keys(TACTIC_OPTIONS) as (keyof typeof TACTIC_OPTIONS)[]

const choosePreset = (id: PresetId) => emit('update:modelValue', presetTactics(id))

const set = (key: keyof typeof TACTIC_OPTIONS, value: string) => emit('update:modelValue', { ...props.modelValue, [key]: value, preset: 'custom' })
</script>

<template>
    <div class="tactics">
        <div class="tactics__presets" role="radiogroup" aria-label="Tactical preset">
            <button v-for="(preset, id) in PRESETS" :key="id" type="button" role="radio" :aria-checked="modelValue.preset === id" @click="choosePreset(id)">
                <strong>{{ preset.label }}</strong>
                <span>{{ preset.description }}</span>
            </button>
        </div>
        <div v-for="key in keys" :key="key" class="tactics__row">
            <span :id="`tactic-${key}`" class="tactics__label">{{ TACTIC_LABELS[key] }}</span>
            <div class="tactics__options" role="radiogroup" :aria-labelledby="`tactic-${key}`">
                <button v-for="[value, label] in TACTIC_OPTIONS[key]" :key="value" type="button" role="radio" :aria-checked="modelValue[key] === value" @click="set(key, value)">{{ label }}</button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.tactics {
    display: grid;
    gap: var(--space-3);
}

.tactics__presets {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 1px;
    border: 1px solid var(--c-line);
    border-radius: 6px;
    overflow: hidden;
    background: var(--c-line);
}

.tactics__presets button {
    display: grid;
    gap: 2px;
    padding: var(--space-2) var(--space-3);
    border: 0;
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.tactics__presets strong {
    font-size: var(--fs-small);
}

.tactics__presets span {
    font-size: 0.6875rem;
    color: var(--c-text-faint);
}

.tactics__presets button[aria-checked='true'] {
    background: var(--c-accent-soft);
}

.tactics__presets button[aria-checked='true'] strong {
    color: var(--c-accent);
}

.tactics__row {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3);
}

.tactics__label {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.tactics__options {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border-bottom: 1px solid var(--c-line);
}

.tactics__options button {
    min-height: 36px;
    margin-bottom: -1px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.tactics__options button[aria-checked='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.tactics button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: -2px;
}

@media (max-width: 480px) {
    .tactics__row {
        grid-template-columns: minmax(0, 1fr);
        gap: 2px;
    }
}
</style>
