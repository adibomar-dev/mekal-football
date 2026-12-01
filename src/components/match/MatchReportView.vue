<script setup lang="ts">
import { computed, ref } from 'vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import { BIG_SAVE } from '@/match/highlights'
import type { MatchRecord } from '@/match/history'
import { playstyleReport } from '@/match/playstyleReport'
import { renderShareCard, shareCaption } from '@/match/shareCard'
import { PITCH_METRES } from '@/simulation/live/types'
import { describeTactics, TACTIC_LABELS, TACTIC_OPTIONS } from '@/simulation/tactics'
import { getPlaystyleById } from '@/utils/playerMetadata'
import crest from '@/assets/mekal-crest.png'

const props = defineProps<{ record: MatchRecord; saveMessage?: string | null; canReplay?: boolean }>()
const emit = defineEmits<{ rematch: []; another: []; squad: []; history: []; replay: [] }>()

const tab = ref<'overview' | 'players' | 'analysis'>('overview')
const playerSide = ref<'home' | 'away'>('home')
const shareState = ref<string | null>(null)

const name = (id: string | null) => props.record.roster.find((entry) => entry.id === id)?.name ?? 'Unknown'
const teams = computed(() => props.record.teams)
const verdict = computed(() => {
    const { home, away } = props.record.score
    return home > away ? 'Mekal FC win' : home < away ? `${props.record.opponent.name} win` : 'Draw'
})
const goals = computed(() => props.record.events.filter((event) => event.type === 'goal'))
const moments = computed(() => props.record.events.filter((event) => ['goal', 'red_card', 'penalty'].includes(event.type) || (event.type === 'save' && (event.chance ?? 0) >= BIG_SAVE)))
const accuracy = (made: number, total: number) => (total ? Math.round((made / total) * 100) : 0)

const keyStats = computed(() => {
    const { home, away } = teams.value
    return [
        ['Possession', `${home.possession}%`, `${away.possession}%`],
        ['Shots', home.shots, away.shots],
        ['On target', home.shotsOnTarget, away.shotsOnTarget],
        ['Pass accuracy', `${accuracy(home.passesCompleted, home.passes)}%`, `${accuracy(away.passesCompleted, away.passes)}%`],
        ['Corners', home.corners, away.corners],
        ['Fouls', home.fouls, away.fouls],
        ['Cards', home.yellowCards + home.redCards, away.yellowCards + away.redCards]
    ] as [string, string | number, string | number][]
})

// Built only from recorded numbers; each sentence states a fact from this match.
const summary = computed(() => {
    const { home, away } = teams.value
    const lines: string[] = []
    const { home: scored, away: conceded } = props.record.score
    const lead = scored > conceded ? `Mekal FC beat ${props.record.opponent.name} ${scored}–${conceded}` : scored < conceded ? `${props.record.opponent.name} beat Mekal FC ${conceded}–${scored}` : `Mekal FC and ${props.record.opponent.name} drew ${scored}–${conceded}`
    lines.push(`${lead}${home.possession >= 55 ? ` with ${home.possession}% of the ball` : home.possession <= 45 ? ` on ${home.possession}% possession` : ''}.`)
    lines.push(`Mekal had ${home.shots} shots (${home.shotsOnTarget} on target) against ${away.shots} (${away.shotsOnTarget}).`)
    if (props.record.playerOfTheMatch) lines.push(`${props.record.playerOfTheMatch.name} was the standout performer with a ${props.record.playerOfTheMatch.rating.toFixed(1)} rating.`)
    return lines
})

const players = computed(() => props.record.players.filter((player) => player.side === playerSide.value && player.minutes > 0).sort((a, b) => b.rating - a.rating))
const shots = computed(() => {
    const isShot = (event: (typeof props.record.events)[number]) => event.type === 'shot' || event.type === 'penalty' || (event.type === 'free_kick' && event.outcome === 'direct')
    return props.record.events.filter(isShot).map((event) => {
        const attacksRight = (event.side === 'home') === (event.period === 1)
        const x = attacksRight ? event.x : PITCH_METRES.length - event.x
        const y = attacksRight ? event.y : PITCH_METRES.width - event.y
        const goal = goals.value.some((item) => item.playerId === event.playerId && item.t >= event.t && item.t - event.t < 5)
        return { id: event.id, side: event.side, goal, x: (x / PITCH_METRES.length) * 100, y: (y / PITCH_METRES.width) * 100 }
    })
})
const periods = computed(() => Array.from({ length: 6 }, (_, index) => {
    const from = index * 900
    const to = index === 5 ? Infinity : from + 900
    const inRange = (event: (typeof props.record.events)[number]) => event.t >= from && event.t < to
    const count = (side: 'home' | 'away') => props.record.events.filter((event) => inRange(event) && event.side === side && (event.type === 'shot' || event.type === 'penalty' || (event.type === 'free_kick' && event.outcome === 'direct'))).length
    return { label: `${index * 15}–${index === 5 ? '90+' : (index + 1) * 15}'`, home: count('home'), away: count('away') }
}))
const maxPeriod = computed(() => Math.max(1, ...periods.value.flatMap((period) => [period.home, period.away])))
const traitRows = computed(() => playstyleReport(props.record.playstyles, props.record.events, props.record.roster, 'home'))

const share = async (kind: 'share' | 'download' | 'copy') => {
    try {
        shareState.value = 'Preparing…'
        const caption = shareCaption(props.record)
        if (kind === 'copy') {
            await navigator.clipboard.writeText(caption)
            shareState.value = 'Caption copied'
            return
        }
        const blob = await renderShareCard(props.record, crest)
        const file = new File([blob], `mekal-xi-${props.record.id}.png`, { type: 'image/png' })
        if (kind === 'share' && navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], text: caption })
            shareState.value = 'Shared'
            return
        }
        const url = URL.createObjectURL(blob)
        Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        shareState.value = 'Image saved'
    } catch (error) {
        shareState.value = error instanceof DOMException && error.name === 'AbortError' ? null : 'Sharing failed. Try downloading instead.'
    }
}

const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
</script>

<template>
    <section class="report" aria-labelledby="report-title">
        <header class="report__head">
            <p class="report__eyebrow">Full-time · {{ verdict }}</p>
            <h2 id="report-title" class="report__score">
                <span class="report__team"><img :src="crest" alt="" width="40" height="42" />Mekal FC</span>
                <span class="num">{{ record.score.home }}–{{ record.score.away }}</span>
                <span class="report__team"><i :style="{ background: record.opponent.colour }">{{ record.opponent.short }}</i>{{ record.opponent.name }}</span>
            </h2>
            <ul class="report__goals">
                <li v-for="goal in goals" :key="goal.id" :class="`is-${goal.side}`">{{ goal.clock }} {{ name(goal.playerId) }}<template v-if="goal.secondaryId"> ({{ name(goal.secondaryId) }})</template></li>
            </ul>
            <p v-if="saveMessage" class="report__note">{{ saveMessage }}</p>
        </header>

        <div class="report__tabs" role="tablist" aria-label="Report">
            <button v-for="[id, label] in ([['overview', 'Overview'], ['players', 'Players'], ['analysis', 'Analysis']] as const)" :key="id" type="button" role="tab" :aria-selected="tab === id" @click="tab = id">{{ label }}</button>
        </div>

        <div v-if="tab === 'overview'" class="report__grid">
            <div>
                <div v-if="record.playerOfTheMatch" class="report__potm">
                    <span>Player of the Match</span>
                    <strong>{{ record.playerOfTheMatch.name }}</strong>
                    <span class="num">{{ record.playerOfTheMatch.rating.toFixed(1) }}</span>
                </div>
                <p v-for="line in summary" :key="line" class="report__summary">{{ line }}</p>
                <h3>Moments</h3>
                <ol class="report__moments">
                    <li v-for="event in moments" :key="event.id"><span class="num">{{ event.clock }}</span>{{ event.type === 'goal' ? `Goal · ${name(event.playerId)}` : event.type === 'red_card' ? `Red card · ${name(event.playerId)}` : event.type === 'penalty' ? `Penalty · ${name(event.playerId)} (${event.outcome})` : `Big save · ${name(event.playerId)}` }}</li>
                    <li v-if="!moments.length" class="report__muted">No major moments.</li>
                </ol>
            </div>
            <dl class="report__stats">
                <div v-for="[label, a, b] in keyStats" :key="label"><dd class="num">{{ a }}</dd><dt>{{ label }}</dt><dd class="num">{{ b }}</dd></div>
            </dl>
        </div>

        <div v-else-if="tab === 'players'">
            <div class="report__sides" role="radiogroup" aria-label="Team">
                <button type="button" role="radio" :aria-checked="playerSide === 'home'" @click="playerSide = 'home'">Mekal FC</button>
                <button type="button" role="radio" :aria-checked="playerSide === 'away'" @click="playerSide = 'away'">{{ record.opponent.name }}</button>
            </div>
            <div class="report__table-wrap">
                <table class="report__table">
                    <thead>
                        <tr><th scope="col">Player</th><th scope="col" title="Rating">Rtg</th><th scope="col" title="Minutes">Min</th><th scope="col" title="Goals">G</th><th scope="col" title="Assists">A</th><th scope="col" title="Shots (on target)">Sh</th><th scope="col" title="Key passes">KP</th><th scope="col" title="Pass accuracy">Pass</th><th scope="col" title="Tackles">Tk</th><th scope="col" title="Interceptions">Int</th><th scope="col" title="Blocks">Blk</th><th scope="col" title="Saves">Sv</th><th scope="col" title="Playstyle moments">PS</th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="player in players" :key="player.id" :class="{ 'is-potm': record.playerOfTheMatch?.id === player.id }">
                            <th scope="row">{{ player.name }} <small>{{ player.position }}</small><small v-if="player.yellow"> 🟨</small><small v-if="player.red"> 🟥</small></th>
                            <td class="num report__rating">{{ player.rating.toFixed(1) }}</td>
                            <td class="num">{{ player.minutes }}</td>
                            <td class="num">{{ player.goals }}</td>
                            <td class="num">{{ player.assists }}</td>
                            <td class="num">{{ player.shots }}<small>({{ player.shotsOnTarget }})</small></td>
                            <td class="num">{{ player.keyPasses }}</td>
                            <td class="num">{{ player.passes ? `${accuracy(player.passesCompleted, player.passes)}%` : '—' }}</td>
                            <td class="num">{{ player.tackles }}</td>
                            <td class="num">{{ player.interceptions }}</td>
                            <td class="num">{{ player.blocks }}</td>
                            <td class="num">{{ player.saves || '—' }}</td>
                            <td class="num">{{ player.playstyleMoments }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p class="report__muted">Ratings start at 6.0 and move with recorded actions, weighted by role. They never change card ratings.</p>
        </div>

        <div v-else class="report__analysis">
            <div>
                <h3>Your tactics · {{ describeTactics(record.tactics) }}</h3>
                <dl class="report__tactics">
                    <div v-for="(label, key) in TACTIC_LABELS" :key="key"><dt>{{ label }}</dt><dd>{{ TACTIC_OPTIONS[key].find(([value]) => value === record.tactics[key])?.[1] }}</dd></div>
                </dl>
                <p class="report__summary">Possession {{ teams.home.possession }}% · pass accuracy {{ accuracy(teams.home.passesCompleted, teams.home.passes) }}% vs {{ accuracy(teams.away.passesCompleted, teams.away.passes) }}% · tackles {{ teams.home.tackles }} vs {{ teams.away.tackles }} · interceptions {{ teams.home.interceptions }} vs {{ teams.away.interceptions }}.</p>
                <h3>Shots by period</h3>
                <ul class="report__periods">
                    <li v-for="period in periods" :key="period.label">
                        <span class="report__bars"><span class="is-home" :style="{ height: `${(period.home / maxPeriod) * 100}%` }" /><span class="is-away" :style="{ height: `${(period.away / maxPeriod) * 100}%`, background: record.opponent.colour }" /></span>
                        <small>{{ period.label }}</small>
                    </li>
                </ul>
            </div>
            <div>
                <h3>Shot map <small>(attacking right · ● goal · ○ other)</small></h3>
                <div class="report__map" aria-label="Shot locations">
                    <span v-for="shot in shots" :key="shot.id" :class="[`is-${shot.side}`, { 'is-goal': shot.goal }]" :style="{ left: `${shot.x}%`, top: `${shot.y}%`, '--away': record.opponent.colour }" />
                </div>
                <h3>Playstyles</h3>
                <ul class="report__traits">
                    <li v-for="row in traitRows" :key="`${row.playerId}${row.playstyle}`">
                        <PlaystyleIcon :id="row.playstyle" :size="24" />
                        <span><strong>{{ getPlaystyleById(row.playstyle)?.name ?? row.playstyle }}</strong> · {{ row.name }}
                            <small v-if="row.passive">Always active: shapes movement and stamina throughout.</small>
                            <small v-else-if="!row.opportunities">No opportunity this match.</small>
                            <small v-else>{{ row.opportunities }} opportunities · {{ row.activations }} activations · {{ row.successes }} successful actions<template v-if="row.moments.length"> · key: {{ row.moments.map((moment) => `${moment.type.replace('_', ' ')} ${moment.clock}`).join(', ') }}</template></small>
                        </span>
                    </li>
                    <li v-if="!traitRows.length" class="report__muted">No Mekal playstyles in this squad.</li>
                </ul>
            </div>
        </div>

        <footer class="report__actions">
            <button class="btn btn--primary btn--sm" type="button" @click="emit('rematch')">Rematch</button>
            <button class="btn btn--ghost btn--sm" type="button" @click="emit('another')">Another opponent</button>
            <button v-if="canReplay" class="btn btn--ghost btn--sm" type="button" @click="emit('replay')">Replay highlights</button>
            <span class="report__share">
                <button v-if="canShare" type="button" @click="share('share')">Share</button>
                <button type="button" @click="share('download')">Download image</button>
                <button type="button" @click="share('copy')">Copy caption</button>
                <small v-if="shareState" aria-live="polite">{{ shareState }}</small>
            </span>
            <button class="report__link" type="button" @click="emit('history')">Match history</button>
            <button class="report__link" type="button" @click="emit('squad')">Back to squad</button>
        </footer>
    </section>
</template>

<style scoped>
.report {
    display: grid;
    gap: var(--space-4);
}

.report__head {
    display: grid;
    gap: var(--space-2);
    text-align: center;
}

.report__eyebrow {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-accent);
}

.report__score {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--space-4);
    font-size: 1rem;
}

.report__score .num {
    font-size: clamp(2.5rem, 7vw, 4rem);
    font-stretch: 62%;
    font-weight: 900;
}

.report__team {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-weight: 750;
}

.report__team:first-child {
    justify-content: flex-end;
}

.report__team i {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    color: #090b0e;
    font-size: 0.6875rem;
    font-style: normal;
    font-weight: 900;
}

.report__goals {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 2px var(--space-4);
    list-style: none;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.report__goals .is-home {
    color: var(--c-text);
}

.report__note {
    font-size: 0.75rem;
    color: var(--c-accent);
}

.report__tabs,
.report__sides {
    display: flex;
    gap: var(--space-5);
    border-bottom: 1px solid var(--c-line);
}

.report__tabs button,
.report__sides button {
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

.report__tabs button[aria-selected='true'],
.report__sides button[aria-checked='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.report__grid,
.report__analysis {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-6);
}

h3 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

h3 small {
    font-weight: 500;
    color: var(--c-text-faint);
}

.report__potm {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0 var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--c-line);
}

.report__potm span:first-child {
    grid-column: 1 / -1;
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-accent);
}

.report__potm strong {
    font-size: 1.25rem;
}

.report__potm .num {
    font-size: 1.75rem;
    font-stretch: 62%;
    font-weight: 900;
    color: var(--c-accent);
}

.report__summary {
    margin-top: var(--space-2);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.report__moments {
    display: grid;
    gap: 4px;
    list-style: none;
    font-size: var(--fs-small);
}

.report__moments .num {
    display: inline-block;
    min-width: 4.5ch;
    color: var(--c-text-faint);
}

.report__stats div {
    display: grid;
    grid-template-columns: 6ch minmax(0, 1fr) 6ch;
    padding: 7px 0;
    border-bottom: 1px solid var(--c-line);
    font-size: var(--fs-small);
    text-align: center;
}

.report__stats dt {
    color: var(--c-text-muted);
}

.report__stats dd:first-child {
    text-align: left;
}

.report__stats dd:last-child {
    text-align: right;
}

.report__table-wrap {
    overflow-x: auto;
}

.report__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8125rem;
}

.report__table th,
.report__table td {
    padding: 7px 6px;
    border-bottom: 1px solid var(--c-line);
    text-align: right;
    white-space: nowrap;
}

.report__table th:first-child {
    text-align: left;
    font-weight: 600;
}

.report__table thead th {
    font-weight: 600;
    color: var(--c-text-faint);
}

.report__table small {
    margin-left: 2px;
    color: var(--c-text-faint);
}

.report__rating {
    font-weight: 800;
    color: var(--c-accent);
}

.is-potm th {
    color: var(--c-accent);
}

.report__tactics {
    display: grid;
    grid-template-columns: repeat(5, auto);
    justify-content: start;
    gap: var(--space-4);
}

.report__tactics dt {
    font-size: 0.6875rem;
    color: var(--c-text-faint);
}

.report__tactics dd {
    font-size: var(--fs-small);
    font-weight: 700;
}

.report__periods {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-2);
    list-style: none;
}

.report__periods li {
    display: grid;
    gap: 4px;
    justify-items: center;
}

.report__bars {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 64px;
}

.report__bars span {
    width: 10px;
    min-height: 2px;
    border-radius: 2px 2px 0 0;
}

.report__bars .is-home {
    background: var(--c-accent);
}

.report__periods small {
    font-size: 0.625rem;
    color: var(--c-text-faint);
}

.report__map {
    position: relative;
    aspect-ratio: 105 / 68;
    border-radius: 6px;
    background: #0f2a1f;
}

.report__map span {
    position: absolute;
    width: 9px;
    height: 9px;
    border: 2px solid var(--c-accent);
    border-radius: 50%;
    translate: -50% -50%;
}

.report__map .is-away {
    border-color: var(--away);
}

.report__map .is-goal {
    background: currentColor;
    border-color: var(--c-accent);
    color: var(--c-accent);
}

.report__map .is-away.is-goal {
    background: var(--away);
    border-color: var(--away);
}

.report__traits {
    display: grid;
    gap: var(--space-2);
    list-style: none;
    font-size: var(--fs-small);
}

.report__traits li {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
}

.report__traits small {
    display: block;
    color: var(--c-text-faint);
}

.report__muted {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.report__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding-top: var(--space-3);
    border-top: 1px solid var(--c-line);
}

.report__share {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
}

.report__share button,
.report__link {
    min-height: 36px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.report__share small {
    font-size: 0.75rem;
    color: var(--c-accent);
}

.report__link {
    color: var(--c-text-muted);
}

.report button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

@media (max-width: 760px) {
    .report__grid,
    .report__analysis {
        grid-template-columns: minmax(0, 1fr);
    }

    .report__tactics {
        grid-template-columns: repeat(3, auto);
    }
}
</style>
