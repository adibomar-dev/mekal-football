<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import MatchViewport from '@/components/match/MatchViewport.vue'
import TacticsPanel from '@/components/match/TacticsPanel.vue'
import { FORMATIONS, findFormation } from '@/data/formations'
import type { CameraMode } from '@/highlights/camera'
import type { TeamInfo } from '@/highlights/types'
import { HIGHLIGHT_MODES } from '@/match/highlights'
import type { MatchSession, SessionView, VisualSpeed } from '@/match/session'
import { engineFormation } from '@/simulation/config'
import type { TeamTactics } from '@/simulation/tactics'
import type { Player } from '@/types/player'
import { assessPlayer, FIT_TONE } from '@/utils/positionFit'
import { autoPickLineup } from '@/utils/squadSelection'
import { getPlaystyleById } from '@/utils/playerMetadata'

const props = defineProps<{ session: MatchSession; view: SessionView; home: TeamInfo; away: TeamInfo; players: Map<string, Player> }>()
const emit = defineEmits<{ report: []; exit: [] }>()

const viewport = ref<InstanceType<typeof MatchViewport> | null>(null)
const camera = ref<CameraMode>('follow')
const panel = ref<'commentary' | 'stats' | 'timeline'>('commentary')
const drawer = ref<'tactics' | 'subs' | 'formation' | 'takers' | null>(null)
const resumeAfterDrawer = ref(false)
const tactics = ref<TeamTactics | null>(null)
const subOut = ref<string | null>(null)
const goalBanner = ref<{ id: number; text: string; detail: string } | null>(null)
let bannerTimer: ReturnType<typeof setTimeout> | undefined

const roster = computed(() => props.session.roster)
const names = computed(() => new Map(roster.value.map((entry) => [entry.id, entry.name])))
const nameOf = (id: string | null) => (id ? names.value.get(id) ?? 'Unknown' : '')
const live = computed(() => new Map((props.view.snapshot?.players ?? []).map((player) => [player.id, player])))
const ratings = computed(() => new Map((props.view.stats?.players ?? []).map((player) => [player.id, player.rating])))
const subs = computed(() => props.view.management?.subs.home)
const playing = computed(() => props.view.phase === 'highlight' || props.view.phase === 'simulating')
const mekalOnPitch = computed(() => roster.value.filter((entry) => entry.side === 'home' && live.value.get(entry.id)?.onPitch))
const mekalBench = computed(() => roster.value.filter((entry) => entry.side === 'home' && !entry.starter && !live.value.get(entry.id)?.onPitch && (live.value.get(entry.id)?.minutes ?? 0) === 0 && !subs.value?.pending.some((item) => item.inId === entry.id)))
const stats = computed(() => props.view.stats?.teams)
const currentFormation = computed(() => FORMATIONS.find((formation) => engineFormation(formation) === props.view.management?.formation.home)?.id ?? null)
const takerOptions = computed(() => mekalOnPitch.value.filter((entry) => !entry.goalkeeper))

const playerFor = (id: string) => props.players.get(id.replace(/^home:/, ''))

const effectiveAt = (id: string) => {
    const player = playerFor(id)
    const slot = live.value.get(id)?.slot
    return player && slot ? assessPlayer(player, slot) : null
}

const statRows = computed(() => {
    const home = stats.value?.home
    const away = stats.value?.away
    if (!home || !away) return []
    const accuracy = (made: number, total: number) => (total ? Math.round((made / total) * 100) : 0)
    return [
        ['Possession', `${home.possession}%`, `${away.possession}%`],
        ['Shots', home.shots, away.shots],
        ['On target', home.shotsOnTarget, away.shotsOnTarget],
        ['Passes', home.passes, away.passes],
        ['Pass accuracy', `${accuracy(home.passesCompleted, home.passes)}%`, `${accuracy(away.passesCompleted, away.passes)}%`],
        ['Tackles', home.tackles, away.tackles],
        ['Interceptions', home.interceptions, away.interceptions],
        ['Fouls', home.fouls, away.fouls],
        ['Corners', home.corners, away.corners],
        ['Saves', home.saves, away.saves]
    ] as [string, string | number, string | number][]
})

const goals = computed(() => props.view.timeline.filter((event) => event.type === 'goal'))

const togglePlay = () => (props.view.paused ? props.session.resume() : props.session.pause())

const openDrawer = (kind: NonNullable<typeof drawer.value>) => {
    if (!drawer.value) resumeAfterDrawer.value = !props.view.paused && props.view.phase !== 'half-time'
    tactics.value = props.view.management ? { ...props.view.management.tactics.home } : null
    drawer.value = kind
    subOut.value = null
    props.session.pause()
}

const closeDrawer = () => {
    drawer.value = null
    if (resumeAfterDrawer.value) props.session.resume()
}

const applyTactics = async () => {
    if (tactics.value) await props.session.command({ kind: 'tactics', side: 'home', tactics: tactics.value })
}

const substitute = async (inId: string) => {
    if (!subOut.value) return
    await props.session.command({ kind: 'substitute', side: 'home', outId: subOut.value, inId })
    subOut.value = null
}

const changeFormation = async (id: string) => {
    const formation = findFormation(id)
    const onPitch = mekalOnPitch.value.map((entry) => playerFor(entry.id)).filter((player): player is Player => Boolean(player))
    const picks = autoPickLineup(formation, onPitch)
    const used = new Set(Object.values(picks))
    const open = formation.slots.filter((slot) => !picks[slot.id])
    onPitch.filter((player) => !used.has(player.id)).forEach((player, index) => {
        const slot = open[index]
        if (slot) picks[slot.id] = player.id
    })
    const slots = Object.fromEntries(formation.slots.flatMap((slot) => (picks[slot.id] ? [[`home:${picks[slot.id]}`, { position: slot.position, x: slot.x }]] : [])))
    await props.session.command({ kind: 'formation', side: 'home', formation: engineFormation(formation), slots })
}

const setTaker = (kind: 'penalty' | 'free_kick' | 'corner', id: string) =>
    props.session.command({ kind: 'takers', side: 'home', takers: { ...(props.view.management?.takers.home ?? {}), [kind]: id } })

const replayGoal = (eventId: number) => {
    const window = props.view.windows.find((item) => item.eventIds.includes(eventId))
    if (window) props.session.replayWindow(window)
}

watch(() => goals.value.length, (count, previous) => {
    if (count <= (previous ?? 0)) return
    const goal = goals.value.at(-1)!
    goalBanner.value = { id: goal.id, text: `Goal · ${nameOf(goal.playerId)} ${goal.clock}`, detail: goal.secondaryId ? `Assist: ${nameOf(goal.secondaryId)}` : goal.side === 'home' ? 'Mekal FC' : props.away.name }
    clearTimeout(bannerTimer)
    bannerTimer = setTimeout(() => (goalBanner.value = null), 4500)
})

onBeforeUnmount(() => clearTimeout(bannerTimer))
</script>

<template>
    <div class="live">
        <header class="live__board">
            <button class="live__exit" type="button" aria-label="Leave match" @click="emit('exit')">✕</button>
            <div class="live__score" aria-live="polite">
                <span class="live__team">{{ home.short }}</span>
                <span class="live__goals num">{{ view.score.home }}–{{ view.score.away }}</span>
                <span class="live__team">{{ away.short }}</span>
                <span class="live__clock num">{{ view.clock }}</span>
            </div>
            <p class="live__state">
                <template v-if="view.replaying">Replay</template>
                <template v-else-if="view.phase === 'highlight' && view.highlight">{{ view.highlight.reason }}</template>
                <template v-else-if="view.phase === 'simulating'">Simulating</template>
                <template v-else-if="view.phase === 'half-time'">Half-time</template>
                <template v-else-if="view.phase === 'full-time'">Full-time</template>
                <template v-if="view.paused && playing"> · Paused</template>
            </p>
        </header>

        <div class="live__main">
            <MatchViewport ref="viewport" class="live__pitch" :home="home" :away="away" :roster="roster" :frame="() => session.renderFrame()" :camera="camera" :dimmed="view.phase === 'simulating' && !view.replaying">
                <div v-if="view.phase === 'simulating' && !view.replaying" class="live__overlay" role="status">
                    <p class="num">{{ view.clock }}</p>
                    <span class="live__progress" aria-hidden="true"><span :style="{ transform: `scaleX(${view.progress})` }" /></span>
                </div>
                <Transition name="banner">
                    <div v-if="goalBanner" :key="goalBanner.id" class="live__banner" role="status"><strong>{{ goalBanner.text }}</strong><span>{{ goalBanner.detail }}</span></div>
                </Transition>
                <div v-if="view.phase === 'half-time'" class="live__checkpoint">
                    <h2>Half-time · {{ view.score.home }}–{{ view.score.away }}</h2>
                    <dl v-if="stats">
                        <div><dt>Possession</dt><dd class="num">{{ stats.home.possession }}% – {{ stats.away.possession }}%</dd></div>
                        <div><dt>Shots</dt><dd class="num">{{ stats.home.shots }} – {{ stats.away.shots }}</dd></div>
                        <div><dt>On target</dt><dd class="num">{{ stats.home.shotsOnTarget }} – {{ stats.away.shotsOnTarget }}</dd></div>
                    </dl>
                    <div class="live__checkpoint-actions">
                        <button class="btn btn--ghost btn--sm" type="button" @click="openDrawer('subs')">Substitutions</button>
                        <button class="btn btn--ghost btn--sm" type="button" @click="openDrawer('tactics')">Tactics</button>
                        <button class="btn btn--primary btn--sm" type="button" @click="session.continueSecondHalf()">Start second half</button>
                    </div>
                </div>
                <div v-if="view.phase === 'full-time'" class="live__checkpoint">
                    <h2>Full-time · {{ view.score.home }}–{{ view.score.away }}</h2>
                    <button class="btn btn--primary btn--sm" type="button" @click="emit('report')">Match report</button>
                </div>
                <p v-if="view.phase === 'error'" class="live__error" role="alert">{{ view.error }}</p>
            </MatchViewport>

            <aside class="live__side">
                <div class="live__tabs" role="tablist" aria-label="Match information">
                    <button v-for="[id, label] in ([['commentary', 'Commentary'], ['stats', 'Stats'], ['timeline', 'Timeline']] as const)" :key="id" type="button" role="tab" :aria-selected="panel === id" @click="panel = id">{{ label }}</button>
                </div>
                <ol v-if="panel === 'commentary'" class="live__feed" aria-live="polite">
                    <li v-for="line in view.commentary" :key="line.id" :class="`is-${line.type}`">
                        <span class="num">{{ line.clock }}</span>
                        <span>{{ line.text }}<span v-if="line.playstyles.length" class="live__styles"><span v-for="id in line.playstyles" :key="id"><PlaystyleIcon :id="id" :size="16" />{{ getPlaystyleById(id)?.name }}</span></span></span>
                    </li>
                    <li v-if="!view.commentary.length" class="live__muted">Waiting for kick-off…</li>
                </ol>
                <dl v-else-if="panel === 'stats'" class="live__stats">
                    <div v-for="[label, a, b] in statRows" :key="label"><dd class="num">{{ a }}</dd><dt>{{ label }}</dt><dd class="num">{{ b }}</dd></div>
                </dl>
                <ol v-else class="live__timeline">
                    <li v-for="event in view.timeline" :key="event.id" :class="`is-${event.side ?? 'neutral'}`">
                        <span class="num">{{ event.clock }}</span>
                        <span>{{ event.type === 'goal' ? `⚽ ${nameOf(event.playerId)}` : event.type === 'yellow_card' ? `🟨 ${nameOf(event.playerId)}` : event.type === 'red_card' ? `🟥 ${nameOf(event.playerId)}` : event.type === 'substitution' ? `↔ ${nameOf(event.playerId)} for ${nameOf(event.secondaryId)}` : event.type === 'save' ? `Save · ${nameOf(event.playerId)}` : event.type.replace('_', ' ') }}</span>
                        <button v-if="event.type === 'goal' && view.windows.some((item) => item.eventIds.includes(event.id))" type="button" class="live__link" @click="replayGoal(event.id)">Replay</button>
                    </li>
                    <li v-if="!view.timeline.length" class="live__muted">Nothing major yet.</li>
                </ol>
            </aside>
        </div>

        <footer class="live__controls">
            <button type="button" :disabled="!playing" @click="togglePlay">{{ view.paused ? 'Resume' : 'Pause' }}</button>
            <button type="button" :disabled="!view.highlight && !view.replaying" @click="session.skipHighlight()">Skip</button>
            <span class="live__group" role="radiogroup" aria-label="Highlight speed">
                <button v-for="speed in ([1, 2, 4] as VisualSpeed[])" :key="speed" type="button" role="radio" :aria-checked="view.speed === speed" @click="session.setSpeed(speed)">{{ speed }}×</button>
            </span>
            <label class="live__select">
                <span class="sr-only">Highlight mode</span>
                <select :value="view.mode" :disabled="view.phase === 'full-time'" @change="session.setMode(($event.target as HTMLSelectElement).value as typeof view.mode)">
                    <option v-for="item in HIGHLIGHT_MODES" :key="item.id" :value="item.id">{{ item.label }}</option>
                </select>
            </label>
            <span class="live__group" role="radiogroup" aria-label="Camera">
                <button type="button" role="radio" :aria-checked="camera === 'follow'" @click="camera = 'follow'">Follow</button>
                <button type="button" role="radio" :aria-checked="camera === 'tactical'" @click="camera = 'tactical'">Tactical</button>
            </span>
            <button type="button" @click="viewport?.toggleFullscreen()">Fullscreen</button>
            <button class="live__manage" type="button" :disabled="view.phase === 'full-time' || view.phase === 'loading'" @click="openDrawer('tactics')">Manage</button>
        </footer>

        <Teleport to="body">
            <div v-if="drawer" class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" @click.self="closeDrawer" @keydown.esc="closeDrawer">
                <div class="drawer__panel">
                    <header class="drawer__head">
                        <h2 id="drawer-title">Manage · {{ view.clock }}</h2>
                        <button type="button" class="drawer__close" aria-label="Close" @click="closeDrawer">✕</button>
                    </header>
                    <div class="drawer__tabs" role="tablist">
                        <button v-for="[id, label] in ([['tactics', 'Tactics'], ['subs', 'Substitutions'], ['formation', 'Formation'], ['takers', 'Set pieces']] as const)" :key="id" type="button" role="tab" :aria-selected="drawer === id" @click="drawer = id">{{ label }}</button>
                    </div>
                    <div class="drawer__body">
                        <template v-if="drawer === 'tactics' && tactics">
                            <TacticsPanel v-model="tactics" />
                            <button class="btn btn--primary btn--sm" type="button" @click="applyTactics">Apply tactics</button>
                        </template>
                        <template v-else-if="drawer === 'subs' && subs">
                            <p class="drawer__note">{{ subs.used }}/5 used · {{ subs.windows }}/3 in-play windows. Changes happen at the next stoppage; half-time changes don't use a window.</p>
                            <ul v-if="subs.pending.length" class="drawer__pending">
                                <li v-for="item in subs.pending" :key="item.outId">{{ nameOf(item.inId) }} for {{ nameOf(item.outId) }} <button type="button" class="live__link" @click="session.command({ kind: 'cancelSubstitute', side: 'home', outId: item.outId })">Cancel</button></li>
                            </ul>
                            <h3>On the pitch · choose who comes off</h3>
                            <ul class="drawer__players">
                                <li v-for="entry in mekalOnPitch" :key="entry.id">
                                    <button type="button" :aria-pressed="subOut === entry.id" :disabled="subs.pending.some((item) => item.outId === entry.id)" @click="subOut = subOut === entry.id ? null : entry.id">
                                        <span class="num">{{ entry.number }}</span>
                                        <strong>{{ entry.name }}</strong>
                                        <span>{{ live.get(entry.id)?.slot }}</span>
                                        <span v-if="effectiveAt(entry.id)" class="num" :class="`is-${FIT_TONE[effectiveAt(entry.id)!.fit]}`">{{ effectiveAt(entry.id)!.effective }}</span>
                                        <span class="drawer__stamina" :title="`Stamina ${live.get(entry.id)?.stamina}%`"><span :style="{ width: `${live.get(entry.id)?.stamina ?? 0}%` }" /></span>
                                        <span class="num">{{ ratings.get(entry.id)?.toFixed(1) }}</span>
                                        <PlaystyleIcon v-for="id in entry.playstyles.slice(0, 3)" :key="id" :id="id" :size="16" />
                                    </button>
                                </li>
                            </ul>
                            <h3>Bench{{ subOut ? ` · bring on for ${nameOf(subOut)}` : '' }}</h3>
                            <ul class="drawer__players">
                                <li v-for="entry in mekalBench" :key="entry.id">
                                    <button type="button" :disabled="!subOut" @click="substitute(entry.id)">
                                        <span class="num">{{ entry.number }}</span>
                                        <strong>{{ entry.name }}</strong>
                                        <span>{{ entry.position }}</span>
                                        <span v-if="subOut && playerFor(entry.id) && live.get(subOut)?.slot" class="num">{{ assessPlayer(playerFor(entry.id)!, live.get(subOut)!.slot!).effective }}</span>
                                        <PlaystyleIcon v-for="id in entry.playstyles.slice(0, 3)" :key="id" :id="id" :size="16" />
                                    </button>
                                </li>
                                <li v-if="!mekalBench.length" class="live__muted">No substitutes available.</li>
                            </ul>
                        </template>
                        <template v-else-if="drawer === 'formation'">
                            <p class="drawer__note">Players are re-assigned by position fit. Out-of-position penalties are the same as in the squad builder.</p>
                            <div class="drawer__formations">
                                <button v-for="formation in FORMATIONS" :key="formation.id" type="button" :aria-pressed="currentFormation === formation.id" @click="changeFormation(formation.id)">{{ formation.label }}</button>
                            </div>
                        </template>
                        <template v-else-if="drawer === 'takers'">
                            <label v-for="[kind, label] in ([['penalty', 'Penalties'], ['free_kick', 'Free kicks'], ['corner', 'Corners']] as const)" :key="kind" class="drawer__taker">
                                <span>{{ label }}</span>
                                <select :value="view.management?.takers.home[kind]" @change="setTaker(kind, ($event.target as HTMLSelectElement).value)">
                                    <option v-for="entry in takerOptions" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
                                </select>
                            </label>
                        </template>
                        <p v-if="view.message" class="drawer__message" role="status">{{ view.message }}</p>
                    </div>
                    <footer class="drawer__foot">
                        <button class="btn btn--primary btn--sm" type="button" @click="closeDrawer">{{ resumeAfterDrawer ? 'Done · resume' : 'Done' }}</button>
                    </footer>
                </div>
            </div>
        </Teleport>
    </div>
</template>

<style scoped>
.live {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    height: 100%;
    min-height: 0;
}

.live__board {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--c-line);
}

.live__exit {
    width: 36px;
    height: 36px;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.live__score {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: var(--space-3);
}

.live__team {
    font-size: var(--fs-small);
    font-weight: 800;
    letter-spacing: 0.06em;
}

.live__goals {
    font-size: 1.75rem;
    font-stretch: 62%;
    font-weight: 900;
}

.live__clock {
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--c-accent);
}

.live__state {
    min-width: 120px;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
    text-align: right;
}

.live__main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    min-height: 0;
}

.live__pitch {
    min-height: 260px;
}

.live__overlay {
    position: absolute;
    inset: auto 0 0;
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    padding: var(--space-4);
    pointer-events: none;
}

.live__overlay p {
    font-size: 2rem;
    font-stretch: 62%;
    font-weight: 900;
}

.live__progress {
    width: min(320px, 70%);
    height: 3px;
    border-radius: 2px;
    background: rgb(248 250 252 / 0.15);
}

.live__progress span {
    display: block;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left;
}

.live__banner {
    position: absolute;
    top: var(--space-4);
    left: 50%;
    display: grid;
    justify-items: center;
    padding: var(--space-2) var(--space-5);
    border-radius: 6px;
    background: rgb(9 11 14 / 0.88);
    translate: -50% 0;
}

.live__banner strong {
    font-size: 1.125rem;
    color: var(--c-accent);
}

.live__banner span {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.banner-enter-active,
.banner-leave-active {
    transition: opacity 240ms, transform 240ms;
}

.banner-enter-from,
.banner-leave-to {
    opacity: 0;
    transform: translateY(-8px);
}

.live__checkpoint {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--space-3);
    padding: var(--space-4);
    background: rgb(9 11 14 / 0.82);
    text-align: center;
}

.live__checkpoint h2 {
    font-size: 1.5rem;
    font-weight: 850;
}

.live__checkpoint dl {
    display: flex;
    gap: var(--space-5);
}

.live__checkpoint dt {
    font-size: 0.6875rem;
    color: var(--c-text-faint);
}

.live__checkpoint dd {
    font-weight: 800;
}

.live__checkpoint-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
}

.live__error {
    position: absolute;
    inset: auto 0 0;
    padding: var(--space-3);
    background: rgb(9 11 14 / 0.9);
    color: var(--c-danger);
    text-align: center;
}

.live__side {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-height: 0;
    border-left: 1px solid var(--c-line);
}

.live__tabs,
.drawer__tabs {
    display: flex;
    gap: var(--space-4);
    padding: 0 var(--space-3);
    border-bottom: 1px solid var(--c-line);
}

.live__tabs button,
.drawer__tabs button {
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

.live__tabs button[aria-selected='true'],
.drawer__tabs button[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.live__feed,
.live__timeline,
.live__stats {
    min-height: 0;
    padding: var(--space-2) var(--space-3);
    overflow-y: auto;
    list-style: none;
}

.live__feed li,
.live__timeline li {
    display: grid;
    grid-template-columns: 4.5ch minmax(0, 1fr) auto;
    gap: var(--space-2);
    padding: 5px 0;
    font-size: 0.8125rem;
    color: var(--c-text-muted);
}

.live__feed .num,
.live__timeline .num {
    color: var(--c-text-faint);
}

.live__feed .is-goal {
    font-weight: 700;
    color: var(--c-accent);
}

.live__feed .is-save,
.live__feed .is-red_card,
.live__feed .is-penalty {
    color: var(--c-text);
}

.live__timeline .is-home {
    color: var(--c-text);
}

.live__styles {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;
    font-size: 0.6875rem;
    color: var(--c-accent);
}

.live__styles > span {
    display: inline-flex;
    align-items: center;
    gap: 3px;
}

.live__stats div {
    display: grid;
    grid-template-columns: 6ch minmax(0, 1fr) 6ch;
    padding: 6px 0;
    border-bottom: 1px solid var(--c-line);
    font-size: 0.8125rem;
    text-align: center;
}

.live__stats dt {
    color: var(--c-text-muted);
}

.live__stats dd:first-child {
    text-align: left;
}

.live__stats dd:last-child {
    text-align: right;
}

.live__muted {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.live__link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-accent);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 650;
    cursor: pointer;
}

.live__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-4);
    padding: var(--space-2) var(--space-4) calc(var(--space-2) + env(safe-area-inset-bottom));
    border-top: 1px solid var(--c-line);
}

.live__controls button {
    min-height: 40px;
    padding: 0 var(--space-1);
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.live__controls button:disabled {
    color: var(--c-text-faint);
    cursor: default;
}

.live__group {
    display: inline-flex;
    gap: var(--space-2);
}

.live__group button {
    color: var(--c-text-muted);
}

.live__group button[aria-checked='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.live__select select {
    min-height: 34px;
    padding: 0 var(--space-2);
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: var(--c-surface-sunken);
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
}

.live__manage {
    margin-left: auto;
    color: var(--c-accent) !important;
}

.live button:focus-visible,
.live select:focus-visible,
.drawer button:focus-visible,
.drawer select:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.drawer {
    position: fixed;
    inset: 0;
    z-index: 130;
    display: flex;
    justify-content: flex-end;
    background: rgb(5 6 8 / 0.6);
}

.drawer__panel {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    width: min(460px, 100%);
    height: 100%;
    border-left: 1px solid var(--c-line);
    background: var(--c-surface);
}

.drawer__head,
.drawer__foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-3) var(--space-4);
}

.drawer__foot {
    justify-content: flex-end;
    border-top: 1px solid var(--c-line);
}

.drawer__head h2 {
    font-size: 1rem;
    font-weight: 750;
}

.drawer__close {
    width: 36px;
    height: 36px;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.drawer__body {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    padding: var(--space-4);
    overflow-y: auto;
}

.drawer__body h3 {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.drawer__note,
.drawer__message {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.drawer__message {
    color: var(--c-accent);
}

.drawer__pending {
    display: grid;
    gap: 4px;
    list-style: none;
    font-size: var(--fs-small);
}

.drawer__players {
    display: grid;
    list-style: none;
}

.drawer__players button {
    display: grid;
    grid-template-columns: 3ch minmax(0, 1fr) 3.5ch 3ch 42px 3.5ch auto;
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
    font-size: 0.8125rem;
    text-align: left;
    cursor: pointer;
}

.drawer__players button[aria-pressed='true'] {
    background: var(--c-accent-soft);
}

.drawer__players button:disabled {
    opacity: 0.55;
    cursor: default;
}

.drawer__players strong {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.drawer__stamina {
    height: 4px;
    border-radius: 2px;
    background: var(--c-line);
}

.drawer__stamina span {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--fit-good);
}

.is-good { color: var(--fit-good); }
.is-close { color: var(--fit-close); }
.is-okay { color: var(--fit-okay); }
.is-poor { color: var(--fit-poor); }
.is-bad { color: var(--fit-bad); }

.drawer__formations {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
}

.drawer__formations button {
    min-height: 40px;
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    cursor: pointer;
}

.drawer__formations button[aria-pressed='true'] {
    border-color: var(--c-accent);
    color: var(--c-accent);
}

.drawer__taker {
    display: grid;
    grid-template-columns: 100px minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.drawer__taker select {
    min-height: 38px;
    padding: 0 var(--space-2);
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: var(--c-surface-sunken);
    color: var(--c-text);
    font: inherit;
}

@media (max-width: 900px) {
    .live__main {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: minmax(220px, 56svh) minmax(0, 1fr);
    }

    .live__side {
        border-left: 0;
        border-top: 1px solid var(--c-line);
    }

    .live__state {
        display: none;
    }

    .live__board {
        grid-template-columns: auto 1fr;
    }

    .drawer {
        align-items: flex-end;
    }

    .drawer__panel {
        width: 100%;
        height: min(86svh, 720px);
        border-left: 0;
        border-top: 1px solid var(--c-line);
        border-radius: 12px 12px 0 0;
    }
}

@media (prefers-reduced-motion: reduce) {
    .banner-enter-active,
    .banner-leave-active {
        transition: none;
    }
}
</style>
