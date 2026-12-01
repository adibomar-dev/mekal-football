<script setup lang="ts">
import { computed } from 'vue'
import { findFormation } from '@/data/formations'
import { chooseKits } from '@/match/kits'
import { opponentStrength } from '@/match/scouting'
import { OPPONENTS } from '@/simulation/opponents'
import { describeTactics } from '@/simulation/tactics'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [id: string]; next: [] }>()

const index = computed(() => Math.max(0, OPPONENTS.findIndex((opponent) => opponent.id === props.modelValue)))
const opponent = computed(() => OPPONENTS[index.value]!)
const strength = computed(() => opponentStrength(opponent.value))
const kits = computed(() => chooseKits(opponent.value))
const formation = computed(() => findFormation(opponent.value.formationId))
const units = computed(() => [
    { label: 'Attack', value: strength.value.attack },
    { label: 'Midfield', value: strength.value.midfield },
    { label: 'Defence', value: strength.value.defence },
    { label: 'Goalkeeper', value: strength.value.goalkeeping }
])

const step = (delta: number) => emit('update:modelValue', OPPONENTS[(index.value + delta + OPPONENTS.length) % OPPONENTS.length]!.id)
</script>

<template>
    <section class="pick" aria-labelledby="pick-title">
        <header class="pick__head">
            <h2 id="pick-title">Choose your opponent</h2>
            <p>All five sides are fictional.</p>
        </header>

        <div class="pick__strip" role="tablist" aria-label="Opponents">
            <button v-for="item in OPPONENTS" :key="item.id" type="button" role="tab" :aria-selected="item.id === opponent.id" @click="emit('update:modelValue', item.id)">
                <span class="pick__dot" :style="{ background: item.colour }" />{{ item.short }}<span class="num">{{ item.overall }}</span>
            </button>
        </div>

        <div class="pick__body" @keydown.left="step(-1)" @keydown.right="step(1)">
            <button class="pick__arrow" type="button" aria-label="Previous opponent" @click="step(-1)">‹</button>
            <div class="pick__identity">
                <span class="pick__badge" :style="{ background: opponent.colour }">{{ opponent.short }}</span>
                <div>
                    <h3>{{ opponent.name }}</h3>
                    <p class="pick__tag">{{ opponent.tagline }}</p>
                </div>
                <p class="pick__identity-text">{{ opponent.identity }}</p>
                <dl class="pick__facts">
                    <div><dt>Difficulty</dt><dd>{{ opponent.difficulty }}</dd></div>
                    <div><dt>Style</dt><dd>{{ describeTactics(opponent.tactics) }}</dd></div>
                    <div><dt>Formation</dt><dd>{{ formation.label }}</dd></div>
                    <div><dt>Kits</dt><dd class="pick__kits"><i :style="{ background: kits.colours.opponent }" title="Their kit" /> vs <i :style="{ background: kits.colours.mekal }" title="Mekal kit" /></dd></div>
                </dl>
            </div>
            <div class="pick__numbers">
                <p class="pick__ovr"><span class="num">{{ opponent.overall }}</span> OVR</p>
                <ul class="pick__units">
                    <li v-for="unit in units" :key="unit.label">
                        <span>{{ unit.label }}</span>
                        <span class="pick__bar" aria-hidden="true"><span :style="{ width: `${unit.value ?? 0}%` }" /></span>
                        <span class="num">{{ unit.value ?? '—' }}</span>
                    </li>
                </ul>
                <div class="pick__formation" aria-hidden="true">
                    <span v-for="slot in formation.slots" :key="slot.id" :style="{ left: `${slot.x}%`, top: `${slot.y}%`, background: opponent.colour }" />
                </div>
            </div>
            <button class="pick__arrow" type="button" aria-label="Next opponent" @click="step(1)">›</button>
        </div>

        <div class="pick__actions">
            <button class="btn btn--primary btn--sm" type="button" @click="emit('next')">Scout {{ opponent.name }}</button>
        </div>
    </section>
</template>

<style scoped>
.pick {
    display: grid;
    gap: var(--space-4);
}

.pick__head h2 {
    font-size: 1.375rem;
    font-weight: 800;
}

.pick__head p {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.pick__strip {
    display: flex;
    gap: var(--space-4);
    border-bottom: 1px solid var(--c-line);
    overflow-x: auto;
    scrollbar-width: none;
}

.pick__strip button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    min-height: 40px;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 750;
    cursor: pointer;
}

.pick__strip button .num {
    font-weight: 600;
    color: var(--c-text-faint);
}

.pick__strip button[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.pick__dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
}

.pick__body {
    display: grid;
    grid-template-columns: auto minmax(0, 1.2fr) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-5);
}

.pick__arrow {
    width: 40px;
    height: 40px;
    border: 1px solid var(--c-line);
    border-radius: 50%;
    background: none;
    color: var(--c-text);
    font-size: 1.5rem;
    line-height: 1;
    cursor: pointer;
}

.pick__identity {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3) var(--space-4);
}

.pick__badge {
    display: grid;
    place-items: center;
    width: 72px;
    height: 72px;
    border-radius: 50%;
    color: #090b0e;
    font-weight: 900;
    letter-spacing: 0.04em;
}

.pick__identity h3 {
    font-size: clamp(1.5rem, 1.2rem + 1.4vw, 2.25rem);
    font-stretch: 75%;
    font-weight: 900;
    line-height: 1;
}

.pick__tag {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.pick__identity-text {
    grid-column: 1 / -1;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.pick__facts {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(4, auto);
    justify-content: start;
    gap: var(--space-5);
}

.pick__facts dt {
    font-size: 0.6875rem;
    color: var(--c-text-faint);
}

.pick__facts dd {
    font-size: var(--fs-small);
    font-weight: 700;
}

.pick__kits {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--c-text-faint);
}

.pick__kits i {
    width: 16px;
    height: 16px;
    border-radius: 3px;
}

.pick__numbers {
    display: grid;
    gap: var(--space-3);
}

.pick__ovr {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.pick__ovr .num {
    font-size: 3rem;
    font-stretch: 62%;
    font-weight: 900;
    color: var(--c-text);
}

.pick__units {
    display: grid;
    gap: 6px;
    list-style: none;
}

.pick__units li {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr) 3ch;
    align-items: center;
    gap: var(--space-2);
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.pick__bar {
    height: 4px;
    border-radius: 2px;
    background: var(--c-line);
}

.pick__bar span {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--c-accent);
}

.pick__formation {
    position: relative;
    aspect-ratio: 68 / 60;
    max-width: 220px;
    border-radius: 6px;
    background: #0f2a1f;
}

.pick__formation span {
    position: absolute;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    translate: -50% -50%;
}

.pick__actions {
    display: flex;
    justify-content: flex-end;
}

.pick button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

@media (max-width: 820px) {
    .pick__body {
        grid-template-columns: minmax(0, 1fr);
    }

    .pick__arrow {
        display: none;
    }

    .pick__facts {
        grid-template-columns: repeat(2, auto);
    }
}
</style>
