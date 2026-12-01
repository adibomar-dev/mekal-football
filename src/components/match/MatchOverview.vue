<script setup lang="ts">
import { computed } from 'vue'
import FormationPitch, { type PitchMarker } from '@/components/match/FormationPitch.vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import type { TeamInfo } from '@/highlights/types'
import type { CommentaryLine, SessionView } from '@/match/session'
import { getPlaystyleById } from '@/utils/playerMetadata'

// Between highlights: match statistics, Mekal's current shape and the commentary so far (all from revealed play).
const props = defineProps<{
    view: SessionView
    home: TeamInfo
    away: TeamInfo
    formationLabel: string | null
    markers: PitchMarker[]
    waiting: boolean
}>()

const homeColour = computed(() => props.home.colour ?? '#5865b8')
const awayColour = computed(() => props.away.colour ?? '#c0392b')

// Only statistics MatchCore records.
const rows = computed(() => {
    const teams = props.view.stats?.teams
    if (!teams) return []
    const accuracy = (made: number, total: number) => (total ? Math.round((made / total) * 100) : 0)
    const list: { label: string; home: number; away: number; suffix?: string; share?: boolean }[] = [
        { label: 'Possession', home: teams.home.possession, away: teams.away.possession, suffix: '%', share: true },
        { label: 'Shots', home: teams.home.shots, away: teams.away.shots },
        { label: 'On Target', home: teams.home.shotsOnTarget, away: teams.away.shotsOnTarget },
        { label: 'Corners', home: teams.home.corners, away: teams.away.corners },
        { label: 'Pass Accuracy', home: accuracy(teams.home.passesCompleted, teams.home.passes), away: accuracy(teams.away.passesCompleted, teams.away.passes), suffix: '%' }
    ]
    return list.map((row) => {
        const total = row.home + row.away
        return { ...row, homeShare: total ? row.home / total : 0, awayShare: total ? row.away / total : 0 }
    })
})

const tier = (line: CommentaryLine) => {
    if (line.type === 'goal') return 'goal'
    if (line.playstyles.length) return 'trait'
    if (['save', 'miss', 'penalty', 'red_card', 'yellow_card', 'shot'].includes(line.type)) return 'major'
    if (['substitution', 'half_time', 'full_time', 'kickoff', 'tactical_change', 'formation_change', 'injury'].includes(line.type)) return 'info'
    return 'routine'
}
const colourOf = (line: CommentaryLine) => (line.side === 'away' ? awayColour.value : homeColour.value)
const traitName = (id: string) => getPlaystyleById(id)?.name ?? id
</script>

<template>
    <div class="overview">
        <header class="overview__head">
            <h2>Match Overview</h2>
            <p v-if="waiting" class="overview__waiting" role="status"><span class="overview__spinner" aria-hidden="true" />Waiting for next highlight…</p>
        </header>

        <section class="card overview__stats" aria-labelledby="overview-stats">
            <div class="card__block">
                <h3 id="overview-stats" class="card__title">Match Stats</h3>
                <p class="stats__teams"><span>{{ home.short }}</span><span>{{ away.short }}</span></p>
                <div v-for="row in rows" :key="row.label" class="stats__row">
                    <span class="num">{{ row.home }}{{ row.suffix }}</span>
                    <span class="stats__label">{{ row.label }}</span>
                    <span class="num">{{ row.away }}{{ row.suffix }}</span>
                    <span class="stats__bars" aria-hidden="true">
                        <span class="is-home"><span :style="{ transform: `scaleX(${row.homeShare})`, background: homeColour }" /></span>
                        <span class="is-away"><span :style="{ transform: `scaleX(${row.awayShare})`, background: awayColour }" /></span>
                    </span>
                </div>
                <p v-if="!rows.length" class="card__empty">Stats appear after kick-off.</p>
            </div>
            <div class="card__block overview__shape">
                <h3 class="card__title">Current Formation <span v-if="formationLabel" class="card__accent">{{ formationLabel }}</span></h3>
                <FormationPitch :markers="markers" :colour="homeColour" compact />
            </div>
        </section>

        <section class="card overview__feed" aria-labelledby="overview-feed">
            <h3 id="overview-feed" class="card__title">Live Commentary</h3>
            <ol class="feed">
                <li v-for="line in view.commentary" :key="line.id" :class="`is-${tier(line)}`" :style="{ '--team': colourOf(line) }">
                    <span class="feed__clock num">{{ line.clock }}</span>
                    <p class="feed__text">
                        <span v-for="id in line.playstyles" :key="id" class="feed__trait"><PlaystyleIcon :id="id" :size="16" />{{ traitName(id) }}</span>
                        <span v-if="line.type === 'goal'" class="feed__goal">Goal</span>
                        {{ line.type === 'goal' ? line.text.replace(/^GOAL!\s*/, '') : line.text }}
                    </p>
                </li>
                <li v-if="!view.commentary.length" class="is-routine"><span class="feed__clock" /><p class="feed__text">Waiting for kick-off…</p></li>
            </ol>
        </section>
    </div>
</template>

<style scoped>
.overview {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    gap: var(--space-3) var(--space-4);
    height: 100%;
    min-height: 0;
    padding: var(--space-3) var(--space-4);
    background: var(--c-canvas);
}

.overview__head {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
}

.overview__head h2 {
    font-size: 1.125rem;
    font-weight: 850;
}

.overview__waiting {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.overview__spinner {
    width: 14px;
    height: 14px;
    border: 2px solid var(--c-line-strong);
    border-top-color: var(--c-accent);
    border-radius: 50%;
    animation: spin 900ms linear infinite;
}

@keyframes spin {
    to {
        transform: rotate(360deg);
    }
}

.card {
    min-height: 0;
    border: 1px solid var(--c-line);
    border-radius: 10px;
    background: var(--c-surface);
}

.card__title {
    margin-bottom: var(--space-2);
    font-size: 0.8125rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--c-text-muted);
}

.card__accent {
    margin-left: var(--space-2);
    color: var(--c-accent);
}

.card__empty {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.overview__stats {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    min-height: 0;
    overflow: hidden;
}

.card__block {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: var(--space-3) var(--space-4);
}

.overview__shape {
    border-left: 1px solid var(--c-line);
}

.overview__shape :deep(.pitch) {
    flex: 1;
    width: auto;
    max-width: 100%;
    min-height: 0;
    border-radius: 6px;
}

.stats__teams {
    display: flex;
    justify-content: space-between;
    font-size: 0.75rem;
    font-weight: 800;
    color: var(--c-text-muted);
}

.stats__row {
    display: grid;
    grid-template-columns: 3.5rem 1fr 3.5rem;
    align-items: center;
    column-gap: 4px;
    row-gap: 5px;
    padding: var(--space-2) 0;
    font-size: var(--fs-small);
}

.stats__row .num {
    font-weight: 800;
}

.stats__row .num:nth-child(3) {
    text-align: right;
}

.stats__label {
    color: var(--c-text-muted);
    text-align: center;
}

.stats__bars {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
}

.stats__bars > span {
    height: 5px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--c-line);
}

.stats__bars span span {
    display: block;
    height: 100%;
    transform-origin: left;
}

.stats__bars .is-home span {
    transform-origin: right;
}

.overview__feed {
    display: flex;
    flex-direction: column;
    padding: var(--space-3) var(--space-4);
}

.feed {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    list-style: none;
    overscroll-behavior: contain;
}

.feed li {
    display: grid;
    grid-template-columns: 3.25rem minmax(0, 1fr);
    gap: var(--space-2);
    padding: 7px var(--space-2);
    border-bottom: 1px solid var(--c-line);
}

.feed__clock {
    font-size: 0.75rem;
    font-weight: 800;
    color: var(--c-text-faint);
}

.feed__text {
    font-size: var(--fs-small);
    line-height: 1.45;
    color: var(--c-text-muted);
}

.feed .is-routine .feed__text {
    color: var(--c-text-faint);
}

.feed .is-info .feed__text {
    font-style: italic;
}

.feed .is-major .feed__text,
.feed .is-trait .feed__text {
    color: var(--c-text);
}

.feed .is-goal {
    margin: 4px 0;
    border-bottom: 0;
    border-left: 3px solid var(--team);
    border-radius: 6px;
    background: color-mix(in srgb, var(--team) 24%, transparent);
}

.feed .is-goal .feed__text {
    color: var(--c-text);
    font-weight: 650;
}

.feed .is-goal .feed__clock {
    color: var(--c-text);
}

.feed__goal {
    margin-right: 6px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-size: 0.6875rem;
    font-weight: 900;
    text-transform: uppercase;
}

.feed__trait {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-right: 6px;
    font-size: 0.75rem;
    font-weight: 900;
    color: var(--c-accent);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    vertical-align: middle;
}

/* Stacked on narrower screens; the page area scrolls instead of the cards. */
@media (max-width: 1100px) {
    .overview {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto auto auto;
        height: auto;
        overflow: visible;
    }

    .overview__feed .feed {
        max-height: 420px;
    }
}

@media (max-width: 640px) {
    .overview__stats {
        grid-template-columns: minmax(0, 1fr);
    }

    .overview__shape {
        border-top: 1px solid var(--c-line);
        border-left: 0;
    }

    .overview__shape :deep(.pitch) {
        width: 100%;
    }
}

@media (prefers-reduced-motion: reduce) {
    .overview__spinner {
        animation: none;
    }
}
</style>
