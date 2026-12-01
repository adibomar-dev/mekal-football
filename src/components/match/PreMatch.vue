<script setup lang="ts">
import { computed, ref } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import TacticsPanel from '@/components/match/TacticsPanel.vue'
import { findFormation } from '@/data/formations'
import { HIGHLIGHT_MODES, type HighlightMode } from '@/match/highlights'
import { scoutingReport, type SquadCheck, type UnitStrength } from '@/match/scouting'
import type { Opponent, OpponentPlayer } from '@/simulation/opponents'
import type { TeamTactics } from '@/simulation/tactics'
import type { Player } from '@/types/player'
import { statLabels } from '@/utils/playerRating'

type Takers = Partial<Record<'penalty' | 'free_kick' | 'corner', string>>

const props = defineProps<{ opponent: Opponent; mine: UnitStrength; mineOverall: number | null; check: SquadCheck; starters: Player[]; tactics: TeamTactics; mode: HighlightMode; takers: Takers }>()
const emit = defineEmits<{ 'update:tactics': [value: TeamTactics]; 'update:mode': [value: HighlightMode]; 'update:takers': [value: Takers]; back: []; kickoff: [] }>()

const tab = ref<'scouting' | 'squad' | 'tactics' | 'takers'>('scouting')
const inspecting = ref<OpponentPlayer | null>(null)
const report = computed(() => scoutingReport(props.opponent, props.mine))
const formation = computed(() => findFormation(props.opponent.formationId))
const xi = computed(() => props.opponent.players.filter((player) => player.starter))
const bench = computed(() => props.opponent.players.filter((player) => !player.starter))
const outfield = computed(() => props.starters.filter((player) => player.position !== 'GK'))

const TAKERS: { key: keyof Takers; label: string }[] = [
    { key: 'penalty', label: 'Penalties' },
    { key: 'free_kick', label: 'Free kicks' },
    { key: 'corner', label: 'Corners' }
]

const setTaker = (key: keyof Takers, id: string) => emit('update:takers', { ...props.takers, [key]: id })
</script>

<template>
    <section class="pre" aria-labelledby="pre-title">
        <header class="pre__head">
            <button class="pre__back" type="button" @click="emit('back')">‹ Opponents</button>
            <h2 id="pre-title">Mekal FC <span class="num">{{ mineOverall ?? '—' }}</span> <span class="pre__vs">vs</span> {{ opponent.name }} <span class="num">{{ opponent.overall }}</span></h2>
        </header>

        <div class="pre__tabs" role="tablist" aria-label="Pre-match">
            <button v-for="[id, label] in ([['scouting', 'Scouting'], ['squad', 'Their XI'], ['tactics', 'Your tactics'], ['takers', 'Set pieces']] as const)" :key="id" type="button" role="tab" :aria-selected="tab === id" @click="tab = id">{{ label }}</button>
        </div>

        <div v-if="tab === 'scouting'" class="pre__grid">
            <div>
                <h3>Head to head</h3>
                <ul class="pre__matchups">
                    <li v-for="row in report.matchups" :key="row.label">
                        <span class="num" :class="{ 'is-better': (row.ours ?? 0) > (row.theirs ?? 0) }">{{ row.ours ?? '—' }}</span>
                        <span>{{ row.label }}</span>
                        <span class="num" :class="{ 'is-better': (row.theirs ?? 0) > (row.ours ?? 0) }">{{ row.theirs ?? '—' }}</span>
                    </li>
                </ul>
                <h3>Key threats</h3>
                <ul class="pre__threats">
                    <li v-for="player in report.threats" :key="player.id">
                        <button type="button" @click="inspecting = player; tab = 'squad'">
                            <span class="num">{{ player.overall }}</span><strong>{{ player.name }}</strong><span>{{ player.position }}</span>
                            <PlaystyleIcon v-for="id in player.playstyles" :key="id" :id="id" :size="20" />
                        </button>
                    </li>
                </ul>
            </div>
            <div>
                <h3>How they play · {{ report.style }}</h3>
                <ul class="pre__notes">
                    <li v-for="line in report.tendencies" :key="line">{{ line }}</li>
                    <li v-for="line in report.strengths" :key="line">{{ line }}</li>
                    <li v-for="line in report.weaknesses" :key="line">{{ line }}</li>
                </ul>
                <h3>Formation · {{ formation.label }}</h3>
            </div>
        </div>

        <div v-else-if="tab === 'squad'" class="pre__grid">
            <ul class="pre__list">
                <li v-for="player in [...xi, ...bench]" :key="player.id" :class="{ 'is-bench': !player.starter }">
                    <button type="button" :aria-pressed="inspecting?.id === player.id" @click="inspecting = player">
                        <span class="num">{{ player.number }}</span><strong>{{ player.name }}</strong><span>{{ player.position }}</span><span class="num">{{ player.overall }}</span>
                    </button>
                </li>
            </ul>
            <div v-if="inspecting" class="pre__player">
                <h3>{{ inspecting.name }} · {{ inspecting.position }} · {{ inspecting.overall }}</h3>
                <p class="pre__muted">{{ inspecting.starter ? 'Starter' : 'Substitute' }} · {{ inspecting.foot === 'both' ? 'Both feet' : `${inspecting.foot[0]!.toUpperCase()}${inspecting.foot.slice(1)} foot` }}</p>
                <dl class="pre__attrs">
                    <div v-for="(value, key) in inspecting.attributes" :key="key"><dt>{{ statLabels(inspecting.position)[key] }}</dt><dd class="num">{{ value }}</dd></div>
                </dl>
                <ul v-if="inspecting.playstyles.length" class="pre__styles">
                    <li v-for="id in inspecting.playstyles" :key="id"><PlaystyleIcon :id="id" :size="26" show-name /></li>
                </ul>
            </div>
            <p v-else class="pre__muted">Select a player to see their attributes and playstyles.</p>
        </div>

        <TacticsPanel v-else-if="tab === 'tactics'" :model-value="tactics" @update:model-value="emit('update:tactics', $event)" />

        <div v-else class="pre__takers">
            <label v-for="item in TAKERS" :key="item.key">
                <span>{{ item.label }}</span>
                <select :value="takers[item.key]" @change="setTaker(item.key, ($event.target as HTMLSelectElement).value)">
                    <option v-for="player in outfield" :key="player.id" :value="player.id">{{ player.name }}</option>
                </select>
            </label>
            <p class="pre__muted">Defaults use shooting, passing and set-piece playstyles. If a taker leaves the pitch, the engine picks the best available player.</p>
        </div>

        <footer class="pre__foot">
            <div class="pre__modes" role="radiogroup" aria-label="How to watch">
                <button v-for="item in HIGHLIGHT_MODES" :key="item.id" type="button" role="radio" :aria-checked="mode === item.id" :title="item.hint" @click="emit('update:mode', item.id)">{{ item.label }}</button>
            </div>
            <ul v-if="!check.ok" class="pre__errors" role="alert">
                <li v-for="error in check.errors" :key="error">{{ error }}</li>
            </ul>
            <p v-else-if="check.testSquad" class="pre__warning">Test squad: this lineup uses "- Test" players, which will be removed after testing.</p>
            <button class="btn btn--primary btn--sm" type="button" :disabled="!check.ok" @click="emit('kickoff')">Kick off</button>
        </footer>
    </section>
</template>

<style scoped>
.pre {
    display: grid;
    gap: var(--space-4);
}

.pre__head {
    display: grid;
    gap: var(--space-1);
}

.pre__back {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    cursor: pointer;
}

.pre__head h2 {
    font-size: 1.25rem;
    font-weight: 800;
}

.pre__head .num {
    color: var(--c-accent);
}

.pre__vs {
    margin-inline: var(--space-2);
    font-weight: 500;
    color: var(--c-text-faint);
}

.pre__tabs {
    display: flex;
    gap: var(--space-5);
    border-bottom: 1px solid var(--c-line);
    overflow-x: auto;
}

.pre__tabs button {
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
    font-weight: 700;
    cursor: pointer;
}

.pre__tabs button[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.pre__grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-6);
}

h3 {
    margin: var(--space-3) 0 var(--space-2);
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.pre__matchups,
.pre__threats,
.pre__notes,
.pre__list,
.pre__styles {
    display: grid;
    list-style: none;
}

.pre__matchups li {
    display: grid;
    grid-template-columns: 3ch minmax(0, 1fr) 3ch;
    gap: var(--space-3);
    padding: 6px 0;
    border-bottom: 1px solid var(--c-line);
    font-size: var(--fs-small);
    text-align: center;
}

.pre__matchups .num {
    font-weight: 800;
    color: var(--c-text-muted);
}

.pre__matchups .is-better {
    color: var(--c-accent);
}

.pre__threats button,
.pre__list button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 40px;
    padding: 0 var(--space-1);
    border: 0;
    border-bottom: 1px solid var(--c-line);
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--fs-small);
    text-align: left;
    cursor: pointer;
}

.pre__threats .num,
.pre__list .num {
    min-width: 2.5ch;
    font-weight: 800;
    color: var(--c-accent);
}

.pre__list span:not(.num) {
    color: var(--c-text-faint);
}

.pre__list .num:last-child {
    margin-left: auto;
    color: var(--c-text);
}

.pre__list .is-bench button {
    color: var(--c-text-muted);
}

.pre__list button[aria-pressed='true'] {
    background: rgb(248 250 252 / 0.04);
}

.pre__notes li {
    padding: 4px 0;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.pre__player {
    display: grid;
    align-content: start;
    gap: var(--space-2);
}

.pre__attrs {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-2);
}

.pre__attrs dt {
    font-size: 0.6875rem;
    color: var(--c-text-faint);
}

.pre__attrs dd {
    font-size: 1.25rem;
    font-stretch: 62%;
    font-weight: 900;
}

.pre__styles {
    gap: var(--space-2);
    font-size: var(--fs-small);
}

.pre__takers {
    display: grid;
    gap: var(--space-3);
    max-width: 440px;
}

.pre__takers label {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.pre__takers select {
    min-height: 38px;
    padding: 0 var(--space-2);
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: var(--c-surface-sunken);
    color: var(--c-text);
    font: inherit;
}

.pre__muted {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.pre__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-5);
    padding-top: var(--space-3);
    border-top: 1px solid var(--c-line);
}

.pre__foot .btn {
    margin-left: auto;
}

.pre__modes {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
}

.pre__modes button {
    min-height: 36px;
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.pre__modes button[aria-checked='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.pre__errors {
    display: grid;
    gap: 2px;
    list-style: none;
    font-size: var(--fs-small);
    color: var(--c-danger);
}

.pre__warning {
    font-size: var(--fs-small);
    color: var(--c-accent);
}

.pre button:focus-visible,
.pre select:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

@media (max-width: 760px) {
    .pre__grid {
        grid-template-columns: minmax(0, 1fr);
    }

    .pre__attrs {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}
</style>
