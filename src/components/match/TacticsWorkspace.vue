<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import FormationPitch, { type PitchMarker } from '@/components/match/FormationPitch.vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import { FORMATIONS, findFormation } from '@/data/formations'
import type { TeamInfo } from '@/highlights/types'
import { currentAssignment, describePlan, isCompletePlan, proposeAssignment, sameAssignment, suitabilityWarnings, swapSlots, type Assignment, type LineupPlayer } from '@/match/formationPlan'
import type { MatchSession, SessionView } from '@/match/session'
import { SUBSTITUTION_RULES, type RosterEntry } from '@/simulation/live/types'
import { PRESETS, presetTactics, TACTIC_LABELS, TACTIC_OPTIONS, type PresetId, type TeamTactics } from '@/simulation/tactics'
import type { Position } from '@/types/player'
import { FIT_LABEL, FIT_TONE, isRegisteredFit } from '@/utils/positionFit'

// Tactics & Formation: everything here is a draft until "Apply Changes"; "Return to Match" discards it.
const props = defineProps<{ session: MatchSession; view: SessionView; home: TeamInfo; roster: RosterEntry[] }>()
const emit = defineEmits<{ close: [] }>()

type TakerKind = 'penalty' | 'free_kick' | 'corner'
const TAKERS: [TakerKind, string][] = [['penalty', 'Penalties'], ['free_kick', 'Free kicks'], ['corner', 'Corners']]
const tacticKeys = Object.keys(TACTIC_OPTIONS) as (keyof typeof TACTIC_OPTIONS)[]

const tab = ref<'formation' | 'subs' | 'takers'>('formation')
const firstTab = ref<HTMLButtonElement | null>(null)
const live = computed(() => new Map((props.view.snapshot?.players ?? []).map((player) => [player.id, player])))
const latest = computed(() => props.view.management)
const homeColour = computed(() => props.home.colour ?? '#5865b8')
const names = computed(() => new Map(props.roster.map((entry) => [entry.id, entry])))
const nameOf = (id: string) => names.value.get(id)?.name ?? 'Unknown'

// ── Lineup: the eleven on the pitch now, with the spot each holds. ──────────────────────────────────────────────
const lineup = computed<LineupPlayer[]>(() => props.roster.filter((entry) => entry.side === 'home' && live.value.get(entry.id)?.onPitch).map((entry) => {
    const state = live.value.get(entry.id)!
    return {
        id: entry.id,
        name: entry.name,
        number: entry.number,
        position: entry.position,
        secondaryPositions: entry.secondaryPositions,
        attributes: entry.attributes,
        goalkeeper: entry.goalkeeper,
        current: state.slot && state.slotX !== null && state.slotY !== null ? { position: state.slot, x: state.slotX, y: state.slotY } : null
    }
}))

const currentFormationId = computed(() => latest.value?.formation.home ?? FORMATIONS[0]!.id)
const currentFormation = computed(() => findFormation(currentFormationId.value))
const baseline = computed(() => currentAssignment(currentFormation.value, lineup.value))

// ── Drafts ──────────────────────────────────────────────────────────────────────────────────────────────────────
const formationId = ref(currentFormationId.value)
const assignment = ref<Assignment>({ ...baseline.value })
const selectedSlot = ref<string | null>(null)
const tactics = ref<TeamTactics>({ ...(latest.value?.tactics.home ?? presetTactics('balanced')) })
const takers = ref<Partial<Record<TakerKind, string>>>({ ...(latest.value?.takers.home ?? {}) })
const plannedSubs = ref<{ outId: string; inId: string }[]>([])
const cancelled = ref<string[]>([])
const subOut = ref<string | null>(null)
const applying = ref(false)
const feedback = ref<{ ok: boolean; text: string } | null>(null)

const draftFormation = computed(() => findFormation(formationId.value))

const chooseFormation = (id: string) => {
    formationId.value = id
    selectedSlot.value = null
    assignment.value = id === currentFormationId.value ? { ...baseline.value } : proposeAssignment(findFormation(id), lineup.value)
}

const autoAssign = () => {
    assignment.value = proposeAssignment(draftFormation.value, lineup.value)
    selectedSlot.value = null
}

// Manual swaps: pick one player on the preview, then another.
const selectSlot = (slotId: string) => {
    if (!selectedSlot.value) {
        selectedSlot.value = slotId
        return
    }
    if (selectedSlot.value !== slotId) assignment.value = swapSlots(assignment.value, selectedSlot.value, slotId)
    selectedSlot.value = null
}

// If a stoppage changes who is on the pitch while the workspace is open, re-plan from the new eleven.
watch(() => lineup.value.map((player) => player.id).sort().join(','), () => {
    if (!isCompletePlan(draftFormation.value, assignment.value, lineup.value)) chooseFormation(formationId.value)
})

const plan = computed(() => describePlan(draftFormation.value, assignment.value, lineup.value))
const changes = computed(() => plan.value.filter((item) => item.from !== null))
const warnings = computed(() => suitabilityWarnings(plan.value))
const formationDirty = computed(() => formationId.value !== currentFormationId.value || !sameAssignment(assignment.value, baseline.value))
const tacticsDirty = computed(() => tacticKeys.some((key) => tactics.value[key] !== latest.value?.tactics.home[key]) || tactics.value.preset !== latest.value?.tactics.home.preset)
const takersDirty = computed(() => TAKERS.some(([kind]) => takers.value[kind] !== latest.value?.takers.home[kind]))
const dirty = computed(() => formationDirty.value || tacticsDirty.value || takersDirty.value || plannedSubs.value.length > 0 || cancelled.value.length > 0)

// ── Pitches ─────────────────────────────────────────────────────────────────────────────────────────────────────
const currentMarkers = computed<PitchMarker[]>(() => lineup.value.flatMap((player) => (player.current ? [{ id: player.id, number: player.number, name: shortName(player.name), label: player.current.position, x: player.current.x, y: player.current.y, goalkeeper: player.goalkeeper }] : [])))
const previewMarkers = computed<PitchMarker[]>(() => plan.value.map((item) => ({
    id: item.slot.id,
    number: item.player.number,
    name: shortName(item.player.name),
    label: item.slot.position,
    x: item.slot.x,
    y: item.slot.y,
    goalkeeper: item.player.goalkeeper,
    tone: !isRegisteredFit(item.fit) ? 'warning' : item.from ? 'changed' : null,
    selected: selectedSlot.value === item.slot.id
})))

function shortName(name: string) {
    const parts = name.split(' - ')[0]!.trim().split(/\s+/)
    return parts.length > 1 ? parts.at(-1)! : parts[0]!
}

// ── Tactics ─────────────────────────────────────────────────────────────────────────────────────────────────────
const setTactic = (key: keyof typeof TACTIC_OPTIONS, value: string) => (tactics.value = { ...tactics.value, [key]: value, preset: 'custom' })
const choosePreset = (id: string) => {
    if (id in PRESETS) tactics.value = presetTactics(id as PresetId)
}

// ── Substitutions (rules come from LiveMatch) ───────────────────────────────────────────────────────────────────
const subs = computed(() => latest.value?.subs.home ?? { used: 0, windows: 0, pending: [] })
const activePending = computed(() => subs.value.pending.filter((item) => !cancelled.value.includes(item.outId)))
const remaining = computed(() => Math.max(0, SUBSTITUTION_RULES.maximum - subs.value.used - activePending.value.length - plannedSubs.value.length))
const atHalfTime = computed(() => props.view.phase === 'half-time')
const windowsLeft = computed(() => SUBSTITUTION_RULES.windows - subs.value.windows)
const windowBlocked = computed(() => !atHalfTime.value && windowsLeft.value <= 0 && !activePending.value.length)
const outgoing = computed(() => new Set([...activePending.value, ...plannedSubs.value].map((item) => item.outId)))
const incoming = computed(() => new Set([...activePending.value, ...plannedSubs.value].map((item) => item.inId)))
const onPitch = computed(() => props.roster.filter((entry) => entry.side === 'home' && live.value.get(entry.id)?.onPitch))
const bench = computed(() => props.roster.filter((entry) => entry.side === 'home' && !live.value.get(entry.id)?.onPitch && (live.value.get(entry.id)?.minutes ?? 0) === 0 && !entry.starter))
const stamina = (id: string) => Math.round(live.value.get(id)?.stamina ?? 0)
const slotOf = (id: string) => live.value.get(id)?.slot ?? names.value.get(id)?.position ?? null

const chooseOut = (id: string) => {
    if (outgoing.value.has(id)) return
    subOut.value = subOut.value === id ? null : id
    tab.value = 'subs'
}

const planSub = (inId: string) => {
    if (!subOut.value || remaining.value <= 0 || windowBlocked.value || incoming.value.has(inId)) return
    plannedSubs.value = [...plannedSubs.value, { outId: subOut.value, inId }]
    subOut.value = null
}

const unplanSub = (outId: string) => (plannedSubs.value = plannedSubs.value.filter((item) => item.outId !== outId))
const cancelPending = (outId: string) => (cancelled.value = [...cancelled.value, outId])

// Suitability of a bench player in the outgoing player's position (squad-builder fit rules).
const benchFit = (entry: RosterEntry) => {
    const position = subOut.value ? slotOf(subOut.value) : null
    if (!position) return null
    const player = lineupFor(entry)
    return describePlan({ id: 'x', label: '', slots: [{ id: 'x', position, x: 0, y: 0 }] }, { x: entry.id }, [player])[0] ?? null
}

const lineupFor = (entry: RosterEntry): LineupPlayer => ({ id: entry.id, name: entry.name, number: entry.number, position: entry.position, secondaryPositions: entry.secondaryPositions, attributes: entry.attributes, goalkeeper: entry.goalkeeper, current: null })

// ── Apply / return ──────────────────────────────────────────────────────────────────────────────────────────────
const apply = async () => {
    if (!dirty.value || applying.value) return
    applying.value = true
    feedback.value = null
    const failures: string[] = []
    const run = async (command: Parameters<MatchSession['command']>[0]) => {
        const result = await props.session.command(command)
        if (!result.ok) failures.push(result.message)
    }
    for (const outId of cancelled.value) await run({ kind: 'cancelSubstitute', side: 'home', outId })
    if (formationDirty.value && isCompletePlan(draftFormation.value, assignment.value, lineup.value)) {
        const slots: Record<string, { position: Position; x: number; y: number }> = {}
        plan.value.forEach((item) => (slots[item.player.id] = { position: item.slot.position, x: item.slot.x, y: item.slot.y }))
        await run({ kind: 'formation', side: 'home', formation: draftFormation.value.id, slots })
    }
    if (tacticsDirty.value) await run({ kind: 'tactics', side: 'home', tactics: { ...tactics.value } })
    if (takersDirty.value) await run({ kind: 'takers', side: 'home', takers: { ...takers.value } })
    for (const item of plannedSubs.value) await run({ kind: 'substitute', side: 'home', outId: item.outId, inId: item.inId })
    applying.value = false
    if (failures.length) {
        feedback.value = { ok: false, text: failures.join(' ') }
        plannedSubs.value = []
        cancelled.value = []
        return
    }
    emit('close')
}

const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
        if (selectedSlot.value) selectedSlot.value = null
        else emit('close')
    }
}

onMounted(() => firstTab.value?.focus())
</script>

<template>
    <div class="workspace" role="dialog" aria-modal="true" aria-label="Tactics and formation" @keydown="onKey">
        <div class="workspace__main">
            <div class="tabs" role="tablist">
                <button ref="firstTab" type="button" role="tab" :aria-selected="tab === 'formation'" @click="tab = 'formation'">Formation &amp; Tactics</button>
                <button type="button" role="tab" :aria-selected="tab === 'subs'" @click="tab = 'subs'">Substitutions</button>
                <button type="button" role="tab" :aria-selected="tab === 'takers'" @click="tab = 'takers'">Set Pieces</button>
            </div>

            <section v-if="tab === 'formation'" class="panel formation">
                <div class="formation__bar">
                    <label class="field">
                        <span>Formation</span>
                        <select :value="formationId" @change="chooseFormation(($event.target as HTMLSelectElement).value)">
                            <option v-for="formation in FORMATIONS" :key="formation.id" :value="formation.id">{{ formation.label }}</option>
                        </select>
                    </label>
                    <p v-if="formationId !== currentFormationId" class="formation__change">Change from <strong>{{ currentFormation.label }}</strong> → <strong class="is-accent">{{ draftFormation.label }}</strong></p>
                    <button type="button" class="ghost" @click="autoAssign">Auto-assign</button>
                </div>

                <div class="formation__pitches">
                    <figure>
                        <figcaption>Current · {{ currentFormation.label }}</figcaption>
                        <FormationPitch :markers="currentMarkers" :colour="homeColour" compact />
                    </figure>
                    <figure class="is-preview">
                        <figcaption>New Formation (Preview) · {{ draftFormation.label }}</figcaption>
                        <FormationPitch :markers="previewMarkers" :colour="homeColour" compact interactive @select="selectSlot" />
                    </figure>
                </div>
                <p class="hint">{{ selectedSlot ? 'Now pick the player to swap with.' : 'Pick two players on the preview to swap their positions.' }}</p>

                <div class="formation__lists">
                    <div>
                        <h3>Position Changes</h3>
                        <ul v-if="changes.length" class="list">
                            <li v-for="item in changes" :key="item.slot.id">
                                <span class="list__name">{{ item.player.name }}</span>
                                <span class="list__move">{{ item.from }} <span aria-hidden="true">→</span><span class="sr-only">to</span> <strong>{{ item.slot.position }}</strong></span>
                            </li>
                        </ul>
                        <p v-else class="empty">Everyone keeps their position.</p>
                    </div>
                    <div>
                        <h3>Position Suitability</h3>
                        <ul v-if="warnings.length" class="list">
                            <li v-for="item in warnings" :key="item.slot.id" class="is-warning">
                                <span class="list__name">{{ item.player.name }} · {{ item.slot.position }}</span>
                                <span class="list__fit" :class="`is-${FIT_TONE[item.fit]}`">{{ FIT_LABEL[item.fit] }} · <span class="num">{{ item.base }} → {{ item.effective }}</span></span>
                            </li>
                        </ul>
                        <p v-else class="empty">Every player is in a registered position.</p>
                    </div>
                </div>
            </section>

            <section v-else-if="tab === 'subs'" class="panel subs">
                <p class="note">
                    <span class="num">{{ remaining }} / {{ SUBSTITUTION_RULES.maximum }}</span> remaining.
                    <template v-if="atHalfTime"> Half-time changes don't use an in-play window.</template>
                    <template v-else> {{ Math.max(0, windowsLeft) }} of {{ SUBSTITUTION_RULES.windows }} in-play windows left; changes happen at the next stoppage.</template>
                </p>
                <p v-if="windowBlocked" class="note is-warning">No in-play substitution windows remain. You can still change at half-time.</p>
                <ul v-if="activePending.length || plannedSubs.length" class="list">
                    <li v-for="item in activePending" :key="`p-${item.outId}`">
                        <span class="list__name">{{ nameOf(item.inId) }} for {{ nameOf(item.outId) }} <span class="tag">Waiting for stoppage</span></span>
                        <button type="button" class="link" @click="cancelPending(item.outId)">Cancel</button>
                    </li>
                    <li v-for="item in plannedSubs" :key="`n-${item.outId}`">
                        <span class="list__name">{{ nameOf(item.inId) }} for {{ nameOf(item.outId) }} <span class="tag is-accent">New</span></span>
                        <button type="button" class="link" @click="unplanSub(item.outId)">Remove</button>
                    </li>
                </ul>
                <div class="subs__columns">
                    <div>
                        <h3>On the pitch · who comes off</h3>
                        <ul class="players">
                            <li v-for="entry in onPitch" :key="entry.id">
                                <button type="button" :aria-pressed="subOut === entry.id" :disabled="outgoing.has(entry.id)" @click="chooseOut(entry.id)">
                                    <span class="num players__number">{{ entry.number }}</span>
                                    <span class="players__name"><strong>{{ entry.name }}</strong><span>{{ slotOf(entry.id) }}</span></span>
                                    <span class="stamina" :title="`Stamina ${stamina(entry.id)}%`"><span :style="{ transform: `scaleX(${stamina(entry.id) / 100})` }" /></span>
                                    <span class="players__traits"><PlaystyleIcon v-for="id in entry.playstyles.slice(0, 2)" :key="id" :id="id" :size="16" /></span>
                                </button>
                            </li>
                        </ul>
                    </div>
                    <div>
                        <h3>Bench{{ subOut ? ` · on for ${nameOf(subOut)}` : '' }}</h3>
                        <ul class="players">
                            <li v-for="entry in bench" :key="entry.id">
                                <button type="button" :disabled="!subOut || remaining <= 0 || windowBlocked || incoming.has(entry.id)" @click="planSub(entry.id)">
                                    <span class="num players__number">{{ entry.number }}</span>
                                    <span class="players__name"><strong>{{ entry.name }}</strong><span>{{ entry.position }}</span></span>
                                    <span v-if="benchFit(entry)" class="num" :class="`is-${FIT_TONE[benchFit(entry)!.fit]}`" :title="FIT_LABEL[benchFit(entry)!.fit]">{{ benchFit(entry)!.effective }}</span>
                                    <span v-else />
                                    <span class="players__traits"><PlaystyleIcon v-for="id in entry.playstyles.slice(0, 2)" :key="id" :id="id" :size="16" /></span>
                                </button>
                            </li>
                            <li v-if="!bench.length" class="empty">No substitutes available.</li>
                        </ul>
                    </div>
                </div>
            </section>

            <section v-else class="panel takers">
                <label v-for="[kind, label] in TAKERS" :key="kind" class="field is-row">
                    <span>{{ label }}</span>
                    <select :value="takers[kind]" @change="takers = { ...takers, [kind]: ($event.target as HTMLSelectElement).value }">
                        <option v-for="entry in onPitch.filter((item) => !item.goalkeeper)" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
                    </select>
                </label>
            </section>
        </div>

        <aside class="workspace__side">
            <section class="panel">
                <h3>Team Instructions</h3>
                <label class="field">
                    <span>Preset</span>
                    <select :value="tactics.preset" @change="choosePreset(($event.target as HTMLSelectElement).value)">
                        <option v-for="(preset, id) in PRESETS" :key="id" :value="id">{{ preset.label }}</option>
                        <option value="custom" disabled>Custom</option>
                    </select>
                </label>
                <div v-for="key in tacticKeys" :key="key" class="instruction">
                    <span :id="`ws-${key}`" class="instruction__label">{{ TACTIC_LABELS[key] }}</span>
                    <div class="segment" role="radiogroup" :aria-labelledby="`ws-${key}`">
                        <button v-for="[value, label] in TACTIC_OPTIONS[key]" :key="value" type="button" role="radio" :aria-checked="tactics[key] === value" @click="setTactic(key, value)">{{ label }}</button>
                    </div>
                </div>
            </section>
            <section class="panel">
                <h3>Substitutions <span class="num muted">{{ remaining }} / {{ SUBSTITUTION_RULES.maximum }} remaining</span></h3>
                <ul class="mini">
                    <li v-for="entry in onPitch" :key="entry.id">
                        <span class="num mini__number">{{ entry.number }}</span>
                        <span class="mini__name">{{ entry.name }}</span>
                        <span class="mini__pos">{{ slotOf(entry.id) }}</span>
                        <span class="stamina" :title="`Stamina ${stamina(entry.id)}%`"><span :style="{ transform: `scaleX(${stamina(entry.id) / 100})` }" /></span>
                        <button type="button" class="mini__sub" :disabled="outgoing.has(entry.id) || remaining <= 0 || windowBlocked" :aria-label="`Substitute ${entry.name}`" @click="chooseOut(entry.id)">
                            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor" /></svg>
                        </button>
                    </li>
                </ul>
            </section>
        </aside>

        <footer class="workspace__foot">
            <p v-if="feedback" class="feedback" :class="{ 'is-error': !feedback.ok }" role="status">{{ feedback.text }}</p>
            <button type="button" class="ghost" @click="emit('close')">Return to Match</button>
            <button type="button" class="primary" :disabled="!dirty || applying" @click="apply">{{ applying ? 'Applying…' : 'Apply Changes' }}</button>
        </footer>
    </div>
</template>

<style scoped>
.workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(300px, 360px);
    grid-template-rows: minmax(0, 1fr) auto;
    grid-template-areas: 'main side' 'foot foot';
    gap: var(--space-3) var(--space-4);
    height: 100%;
    min-height: 0;
    padding: var(--space-3) var(--space-4) 0;
    background: var(--c-canvas);
}

.workspace__main {
    grid-area: main;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
}

.workspace__side {
    grid-area: side;
    display: grid;
    align-content: start;
    gap: var(--space-3);
    min-height: 0;
    overflow-y: auto;
}

.workspace__foot {
    grid-area: foot;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    border-top: 1px solid var(--c-line);
}

.tabs {
    display: flex;
    gap: var(--space-5);
    border-bottom: 1px solid var(--c-line);
}

.tabs button {
    min-height: 42px;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 800;
    cursor: pointer;
}

.tabs button[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.panel {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    min-height: 0;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: 10px;
    background: var(--c-surface);
}

.workspace__main > .panel {
    flex: 1;
    margin-top: var(--space-3);
    overflow-y: auto;
}

h3 {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    font-size: 0.8125rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.muted {
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
    color: var(--c-text-faint);
}

button,
select {
    font: inherit;
}

button:focus-visible,
select:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.field {
    display: grid;
    gap: 4px;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.field.is-row {
    grid-template-columns: 110px minmax(0, 1fr);
    align-items: center;
}

.field select {
    min-height: 36px;
    padding: 0 var(--space-2);
    border: 1px solid var(--c-line-strong);
    border-radius: 6px;
    background: var(--c-surface-sunken);
    color: var(--c-text);
    font-size: var(--fs-small);
}

.ghost,
.primary {
    min-height: 40px;
    padding: 0 var(--space-4);
    border-radius: 8px;
    font-size: var(--fs-small);
    font-weight: 800;
    cursor: pointer;
}

.ghost {
    border: 1px solid var(--c-line-strong);
    background: none;
    color: var(--c-text);
}

.primary {
    border: 0;
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.primary:disabled {
    cursor: default;
    opacity: 0.45;
}

.formation__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-3) var(--space-4);
}

.formation__bar .field select {
    min-width: 140px;
}

.formation__bar .ghost {
    margin-left: auto;
}

.formation__change {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
    padding-bottom: 8px;
}

.is-accent {
    color: var(--c-accent);
}

.formation__pitches {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
}

.formation__pitches figure {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
}

.formation__pitches figcaption {
    font-size: 0.75rem;
    font-weight: 800;
    color: var(--c-text-muted);
}

.formation__pitches :deep(.pitch) {
    max-width: 380px;
    border-radius: 6px;
}

.formation__pitches .is-preview :deep(.pitch) {
    outline: 2px solid var(--c-accent);
}

.hint,
.note,
.empty {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.note {
    color: var(--c-text-muted);
}

.note.is-warning {
    color: var(--fit-poor);
}

.formation__lists {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
}

.formation__lists > div {
    display: grid;
    align-content: start;
    gap: var(--space-2);
}

.list {
    display: grid;
    list-style: none;
}

.list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: 6px 0;
    border-bottom: 1px solid var(--c-line);
    font-size: var(--fs-small);
}

.list__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.list__move strong {
    color: var(--c-accent);
}

.list__fit {
    flex: none;
    font-size: 0.75rem;
    font-weight: 700;
}

.tag {
    margin-left: 6px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--c-surface-raised);
    font-size: 0.6875rem;
    font-weight: 800;
    color: var(--c-text-muted);
}

.tag.is-accent {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.link {
    border: 0;
    background: none;
    color: var(--c-accent);
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
}

.subs__columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
}

.subs__columns > div {
    display: grid;
    align-content: start;
    gap: var(--space-2);
}

.players {
    display: grid;
    list-style: none;
}

.players button {
    display: grid;
    grid-template-columns: 2.5ch minmax(0, 1fr) 48px auto;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 44px;
    padding: 0 var(--space-2);
    border: 0;
    border-bottom: 1px solid var(--c-line);
    background: none;
    color: inherit;
    font-size: 0.8125rem;
    text-align: left;
    cursor: pointer;
}

.players button[aria-pressed='true'] {
    background: var(--c-accent-soft);
}

.players button:disabled {
    cursor: default;
    opacity: 0.5;
}

.players__number {
    color: var(--c-text-faint);
    font-weight: 800;
}

.players__name {
    display: grid;
    min-width: 0;
}

.players__name strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.players__name span {
    font-size: 0.6875rem;
    color: var(--c-text-faint);
}

.players__traits {
    display: flex;
    gap: 2px;
}

.stamina {
    height: 5px;
    border-radius: 3px;
    background: var(--c-line);
    overflow: hidden;
}

.stamina span {
    display: block;
    height: 100%;
    background: var(--fit-good);
    transform-origin: left;
}

.instruction {
    display: grid;
    gap: 4px;
}

.instruction__label {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.segment {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: var(--c-surface-sunken);
}

.segment button {
    min-height: 32px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--c-text-muted);
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
}

.segment button[aria-checked='true'] {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.mini {
    display: grid;
    list-style: none;
}

.mini li {
    display: grid;
    grid-template-columns: 2.5ch minmax(0, 1fr) 3.5ch 44px 28px;
    align-items: center;
    gap: var(--space-2);
    min-height: 32px;
    border-bottom: 1px solid var(--c-line);
    font-size: 0.75rem;
}

.mini__number {
    color: var(--c-text-faint);
    font-weight: 800;
}

.mini__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.mini__pos {
    color: var(--c-text-muted);
    font-weight: 700;
}

.mini__sub {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--c-accent);
    cursor: pointer;
}

.mini__sub:disabled {
    color: var(--c-text-faint);
    cursor: default;
}

.mini__sub:not(:disabled):hover {
    background: var(--c-surface-raised);
}

.feedback {
    margin-right: auto;
    font-size: var(--fs-small);
    color: var(--c-accent);
}

.feedback.is-error {
    color: var(--c-danger);
}

.is-good { color: var(--fit-good); }
.is-close { color: var(--fit-close); }
.is-okay { color: var(--fit-okay); }
.is-poor { color: var(--fit-poor); }
.is-bad { color: var(--fit-bad); }

.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}

@media (max-width: 1100px) {
    .workspace {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto auto auto;
        grid-template-areas: 'main' 'side' 'foot';
        height: auto;
    }

    .workspace__main > .panel,
    .workspace__side {
        overflow: visible;
    }

    .workspace__foot {
        position: sticky;
        bottom: 0;
        background: var(--c-canvas);
    }
}

@media (max-width: 640px) {
    .workspace {
        padding: var(--space-2) var(--space-3) 0;
    }

    .formation__pitches,
    .formation__lists,
    .subs__columns {
        grid-template-columns: minmax(0, 1fr);
    }

    .formation__pitches :deep(.pitch) {
        max-width: 100%;
    }

    .tabs {
        gap: var(--space-4);
        overflow-x: auto;
    }

    .tabs button {
        flex: none;
    }
}
</style>
