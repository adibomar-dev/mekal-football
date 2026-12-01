<script setup lang="ts">
import { loadMetadata } from '@/highlights/metadata'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import HighlightReplay from '@/components/match/HighlightReplay.vue'
import LiveMatchView from '@/components/match/LiveMatchView.vue'
import MatchHistory from '@/components/match/MatchHistory.vue'
import MatchReportView from '@/components/match/MatchReportView.vue'
import OpponentSelect from '@/components/match/OpponentSelect.vue'
import PreMatch from '@/components/match/PreMatch.vue'
import { useSquadBuilder } from '@/composables/useSquadBuilder'
import type { TeamInfo } from '@/highlights/types'
import type { HighlightMode } from '@/match/highlights'
import { getHighlights, saveMatch, type HighlightRecord, type MatchRecord } from '@/match/history'
import { chooseKits, teamInfo } from '@/match/kits'
import { mekalStrength, validateSquad } from '@/match/scouting'
import { MatchSession, type SessionView } from '@/match/session'
import { buildMekalSide } from '@/simulation/adapters/squadAdapter'
import { randomSeed } from '@/simulation/config'
import { computeStats } from '@/simulation/live/stats'
import { findOpponent, opponentSide } from '@/simulation/opponents'
import { presetTactics, type TeamTactics } from '@/simulation/tactics'
import type { Player } from '@/types/player'

type Takers = Partial<Record<'penalty' | 'free_kick' | 'corner', string>>
type Stage = 'select' | 'pre' | 'live' | 'report' | 'history' | 'replay'

const PREFS_KEY = 'mekal-xi:match-prefs'

const emit = defineEmits<{ close: [] }>()

const builder = useSquadBuilder()
const stage = ref<Stage>('select')
const opponentId = ref('malaysian-league')
const tactics = ref<TeamTactics>(presetTactics('balanced'))
const mode = ref<HighlightMode>('key')
const takers = ref<Takers>({})
const session = shallowRef<MatchSession | null>(null)
const view = shallowRef<SessionView | null>(null)
const record = shallowRef<MatchRecord | null>(null)
const highlights = shallowRef<HighlightRecord | null>(null)
const saveMessage = ref<string | null>(null)
const confirmingExit = ref(false)
const teams = shallowRef<{ home: TeamInfo; away: TeamInfo } | null>(null)
const returnTo = ref<Stage>('select')

const opponent = computed(() => findOpponent(opponentId.value))
const starters = computed(() => builder.lineup.value.flatMap((entry) => (entry.player ? [entry.player] : [])))
const bench = computed(() => builder.benchPlayers.value)
const check = computed(() => validateSquad(builder.lineup.value, bench.value, builder.captainId.value, true)) // TEMPORARY: test players may play everywhere until simulation testing is done
const mine = computed(() => mekalStrength(builder.lineup.value))
const players = computed(() => builder.roster.value as Map<string, Player>)

const loadPrefs = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as { tactics?: TeamTactics; mode?: HighlightMode; opponentId?: string } | null
        if (saved?.tactics) tactics.value = saved.tactics
        if (saved?.mode) mode.value = saved.mode
        if (saved?.opponentId) opponentId.value = saved.opponentId
    } catch {
        localStorage.removeItem(PREFS_KEY)
    }
}

const savePrefs = () => {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify({ tactics: tactics.value, mode: mode.value, opponentId: opponentId.value }))
    } catch {
        return
    }
}

// Sensible defaults from shooting, passing and set-piece playstyles; the manager can change them.
const defaultTakers = (): Takers => {
    const outfield = starters.value.filter((player) => player.position !== 'GK')
    const best = (score: (player: Player) => number) => outfield.slice().sort((a, b) => score(b) - score(a))[0]
    const has = (player: Player, id: string) => (player.traits as string[]).includes(id)
    const pick = (score: (player: Player) => number) => {
        const player = best(score)
        return player ? `home:${player.id}` : undefined
    }
    return {
        penalty: pick((player) => player.attributes.sho + (has(player, 'penalty-taker') ? 15 : 0)),
        free_kick: pick((player) => (player.attributes.sho + player.attributes.pas) / 2 + (has(player, 'free-kick-specialist') ? 15 : 0) + (has(player, 'dead-ball-specialist') ? 5 : 0)),
        corner: pick((player) => player.attributes.pas + (has(player, 'dead-ball-specialist') ? 15 : 0) + (has(player, 'pinpoint-crosser') ? 5 : 0))
    }
}

const toPre = () => {
    const valid = new Set(starters.value.map((player) => `home:${player.id}`))
    const defaults = defaultTakers()
    takers.value = Object.fromEntries((['penalty', 'free_kick', 'corner'] as const).map((kind) => [kind, takers.value[kind] && valid.has(takers.value[kind]!) ? takers.value[kind] : defaults[kind]]))
    stage.value = 'pre'
}

const stopSession = () => {
    session.value?.destroy()
    session.value = null
    view.value = null
}

const kickoff = async () => {
    if (!check.value.ok) return
    savePrefs()
    stopSession()
    record.value = null
    highlights.value = null
    const kits = chooseKits(opponent.value)
    teams.value = {
        home: { ...teamInfo('home', 'Mekal FC', 'MEK', kits.mekal, kits.mekalKeeper), colour: kits.colours.mekal },
        away: { ...teamInfo('away', opponent.value.name, opponent.value.short, kits.opponent, kits.opponentKeeper), colour: kits.colours.opponent }
    }
    const mekal = buildMekalSide({ formation: builder.formation.value, entries: builder.lineup.value, bench: bench.value.filter((player): player is Player => Boolean(player)), captainId: builder.captainId.value })
    const metadata = await loadMetadata()
    const awayName = opponent.value.name
    const next = new MatchSession({
        setup: { home: mekal, away: opponentSide(opponent.value), seed: randomSeed(), tactics: { home: tactics.value, away: opponent.value.tactics }, manual: ['home'], takers: { home: takers.value } },
        metadata: metadata.characters,
        mode: mode.value,
        names: (roster) => {
            const map = new Map(roster.map((entry) => [entry.id, entry.name]))
            return { name: (id) => (id ? map.get(id) ?? 'Unknown' : 'Unknown'), team: (side) => (side === 'home' ? 'Mekal FC' : side === 'away' ? awayName : '') }
        },
        onChange: (next) => (view.value = next)
    })
    session.value = next
    stage.value = 'live'
    await next.start()
}

const finish = async () => {
    const current = session.value
    if (!current || !teams.value) return
    const archive = current.archive()
    if (!archive.snapshot) return
    const stats = computeStats(archive.events, archive.snapshot, archive.roster)
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const potm = stats.playerOfTheMatch
    const result: MatchRecord = {
        id,
        date: new Date().toISOString(),
        seed: 0,
        mode: mode.value,
        opponent: { id: opponent.value.id, name: opponent.value.name, short: opponent.value.short, colour: opponent.value.colour },
        kits: { home: teams.value.home.kit, homeKeeper: teams.value.home.goalkeeperKit, away: teams.value.away.kit, awayKeeper: teams.value.away.goalkeeperKit },
        score: { ...archive.snapshot.score },
        formation: { ...archive.snapshot.formation },
        tactics: archive.snapshot.tactics.home,
        roster: archive.roster,
        teams: stats.teams,
        players: stats.players,
        playerOfTheMatch: potm ? { id: potm.id, name: potm.name, rating: potm.rating, side: potm.side } : null,
        events: archive.events.filter((event) => !['pass', 'pass_completed', 'possession_change', 'dribble', 'throw_in', 'goal_kick', 'kickoff', 'advantage'].includes(event.type) || event.playstyles.length),
        playstyles: archive.snapshot.playstyles,
        hasHighlights: archive.windows.length > 0
    }
    result.seed = current.seed
    const kept: HighlightRecord | null = archive.windows.length ? { id, windows: archive.windows, frames: archive.frames, events: archive.events.filter((event) => archive.windows.some((window) => event.t >= window.start - 2 && event.t <= window.end + 2)) } : null
    record.value = result
    highlights.value = kept
    stopSession()
    stage.value = 'report'
    const saved = await saveMatch(result, kept)
    saveMessage.value = saved.message
}

const openRecord = async (item: MatchRecord) => {
    record.value = item
    highlights.value = item.hasHighlights ? await getHighlights(item.id) : null
    teams.value = { home: { side: 'home', name: 'Mekal FC', short: 'MEK', kit: item.kits.home, goalkeeperKit: item.kits.homeKeeper }, away: { side: 'away', name: item.opponent.name, short: item.opponent.short, kit: item.kits.away, goalkeeperKit: item.kits.awayKeeper } }
    opponentId.value = item.opponent.id
    saveMessage.value = null
    stage.value = 'report'
}

const openHistory = () => {
    returnTo.value = stage.value === 'report' ? 'report' : 'select'
    stage.value = 'history'
}

const requestClose = () => {
    if (stage.value === 'live' && view.value?.phase !== 'full-time' && !confirmingExit.value) {
        confirmingExit.value = true
        session.value?.pause()
        return
    }
    stopSession()
    emit('close')
}

const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && stage.value !== 'live') requestClose()
}

const onVisibility = () => {
    if (document.hidden && view.value && !view.value.paused && stage.value === 'live') session.value?.pause()
}

onMounted(() => {
    loadPrefs()
    document.documentElement.classList.add('is-match-open')
    document.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
    stopSession()
    document.documentElement.classList.remove('is-match-open')
    document.removeEventListener('keydown', onKey)
    document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
    <div class="centre" role="dialog" aria-modal="true" aria-label="Mekal XI match centre">
        <header v-if="stage !== 'live' && stage !== 'replay'" class="centre__bar">
            <p class="centre__title">Mekal XI · Match centre</p>
            <button class="centre__link" type="button" @click="openHistory">History</button>
            <button class="centre__close" type="button" aria-label="Close match centre" @click="requestClose">✕</button>
        </header>

        <main class="centre__body" :class="{ 'is-full': stage === 'live' || stage === 'replay' }">
            <OpponentSelect v-if="stage === 'select'" v-model="opponentId" @next="toPre" />
            <PreMatch
                v-else-if="stage === 'pre'"
                v-model:tactics="tactics"
                v-model:mode="mode"
                v-model:takers="takers"
                :opponent="opponent"
                :mine="mine"
                :mine-overall="builder.averageRating.value"
                :check="check"
                :starters="starters"
                @back="stage = 'select'"
                @kickoff="kickoff"
            />
            <LiveMatchView v-else-if="stage === 'live' && session && view && teams" :session="session" :view="view" :home="teams.home" :away="teams.away" :players="players" @report="finish" @exit="requestClose" />
            <p v-else-if="stage === 'live'" class="centre__loading" role="status">Setting up the match…</p>
            <MatchReportView v-else-if="stage === 'report' && record" :record="record" :save-message="saveMessage" :can-replay="Boolean(highlights)" @rematch="toPre(); kickoff()" @another="stage = 'select'" @squad="requestClose" @history="openHistory" @replay="stage = 'replay'" />
            <MatchHistory v-else-if="stage === 'history'" @open="openRecord" @back="stage = returnTo === 'report' && record ? 'report' : 'select'" />
            <HighlightReplay v-else-if="stage === 'replay' && record && highlights && teams" :record="record" :highlights="highlights" :home="teams.home" :away="teams.away" @close="stage = 'report'" />
        </main>

        <div v-if="confirmingExit" class="centre__confirm" role="alertdialog" aria-labelledby="exit-title">
            <div>
                <p id="exit-title">Leave this match? It can't be resumed later.</p>
                <div class="centre__confirm-actions">
                    <button class="btn btn--ghost btn--sm" type="button" @click="confirmingExit = false; session?.resume()">Keep playing</button>
                    <button class="btn btn--primary btn--sm" type="button" @click="requestClose">Leave match</button>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.centre {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    background: var(--c-canvas);
}

.centre__bar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--c-line);
}

.centre__title {
    margin-right: auto;
    font-size: var(--fs-small);
    font-weight: 750;
}

.centre__link,
.centre__close {
    min-height: 36px;
    padding: 0 var(--space-1);
    border: 0;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    cursor: pointer;
}

.centre__body {
    width: min(1180px, 100% - 32px);
    margin: 0 auto;
    padding: var(--space-5) 0 var(--space-7);
    overflow-y: auto;
}

.centre__body.is-full {
    grid-row: 1 / -1;
    width: 100%;
    padding: 0;
    overflow: hidden;
}

/* On small screens the live match stacks pitch and information, so the body scrolls instead. */
@media (max-width: 900px) {
    .centre__body.is-full {
        overflow-y: auto;
    }
}

.centre__loading {
    display: grid;
    place-items: center;
    height: 100%;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.centre__confirm {
    position: fixed;
    inset: 0;
    z-index: 140;
    display: grid;
    place-items: center;
    padding: var(--space-4);
    background: rgb(5 6 8 / 0.7);
}

.centre__confirm > div {
    display: grid;
    gap: var(--space-4);
    max-width: 360px;
    padding: var(--space-5);
    border: 1px solid var(--c-line-strong);
    border-radius: 8px;
    background: var(--c-surface);
}

.centre__confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
}

.centre button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

:global(html.is-match-open) {
    overflow: hidden;
}
</style>
