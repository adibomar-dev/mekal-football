<script setup lang="ts">
import crest from '@/assets/mekal-crest.png'
import type { TeamInfo } from '@/highlights/types'

// Match header: brand/title, both teams, score, scorers and the match clock. `compact` is the in-play header.
defineProps<{
    title: string
    home: TeamInfo
    away: TeamInfo
    score: { home: number; away: number }
    scorers: { home: string[]; away: string[] }
    clock: string
    status: string
    live: boolean
    compact?: boolean
}>()
const emit = defineEmits<{ exit: [] }>()
</script>

<template>
    <header class="board" :class="{ 'is-compact': compact }">
        <div class="board__brand">
            <button class="board__exit" type="button" aria-label="Leave match" @click="emit('exit')">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <span class="board__title">{{ title }}</span>
        </div>

        <div class="board__score" aria-live="polite">
            <div class="board__team is-home">
                <span class="board__name">{{ home.name }}</span>
                <span class="board__short">{{ home.short }}</span>
                <img :src="crest" alt="" class="board__crest" width="34" height="36" />
            </div>
            <p class="board__goals num" :aria-label="`${home.name} ${score.home}, ${away.name} ${score.away}`">
                <span>{{ score.home }}</span><span class="board__dash">–</span><span>{{ score.away }}</span>
            </p>
            <div class="board__team is-away">
                <span class="board__badge" :style="{ '--team': away.colour ?? 'var(--c-surface-raised)' }" aria-hidden="true">{{ away.short.slice(0, 3) }}</span>
                <span class="board__name">{{ away.name }}</span>
                <span class="board__short">{{ away.short }}</span>
            </div>
            <p v-if="!compact" class="board__scorers is-home">{{ scorers.home.join(', ') }}</p>
            <span v-if="!compact" />
            <p v-if="!compact" class="board__scorers is-away">{{ scorers.away.join(', ') }}</p>
        </div>

        <p class="board__clock">
            <span class="num">{{ clock }}</span>
            <span class="board__status" :class="{ 'is-live': live }">{{ status }}</span>
        </p>
    </header>
</template>

<style scoped>
.board {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--c-line);
    background: var(--c-surface-sunken);
}

.board__brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
}

.board__exit {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.board__exit:hover {
    background: var(--c-surface);
    color: var(--c-text);
}

.board__exit:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.board__title {
    overflow: hidden;
    font-size: 1rem;
    font-weight: 850;
    letter-spacing: 0.04em;
    text-overflow: ellipsis;
    text-transform: uppercase;
    white-space: nowrap;
}

.board__score {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    column-gap: var(--space-4);
    row-gap: 2px;
}

.board__team {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    font-size: 1.0625rem;
    font-weight: 800;
}

.board__team.is-home {
    justify-content: flex-end;
}

.board__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.board__short {
    display: none;
    letter-spacing: 0.04em;
}

.board__crest {
    width: 34px;
    height: auto;
}

.board__badge {
    display: grid;
    flex: none;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 2px solid var(--team);
    border-radius: 50%;
    background: color-mix(in srgb, var(--team) 22%, var(--c-surface));
    font-size: 0.625rem;
    font-weight: 900;
    letter-spacing: 0.04em;
}

.board__goals {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: 6px;
    background: var(--c-surface-raised);
    font-size: 1.875rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1.2;
}

.board__dash {
    color: var(--c-text-faint);
}

.board__scorers {
    min-height: 1rem;
    overflow: hidden;
    font-size: 0.75rem;
    color: var(--c-text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.board__scorers.is-home {
    text-align: right;
}

.board__clock {
    display: grid;
    justify-items: end;
    font-weight: 800;
}

.board__clock .num {
    font-size: 1.375rem;
    color: var(--c-accent);
    line-height: 1.1;
}

.board__status {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.board__status.is-live::before {
    content: '';
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: 6px;
    border-radius: 50%;
    background: var(--c-pitch);
    vertical-align: middle;
}

.board.is-compact {
    padding-block: 6px;
}

.board.is-compact .board__goals {
    font-size: 1.5rem;
}

.board.is-compact .board__name {
    display: none;
}

.board.is-compact .board__short {
    display: inline;
}

@media (max-width: 900px) {
    .board {
        grid-template-columns: auto minmax(0, 1fr) auto;
        gap: var(--space-2);
        padding: 6px var(--space-3);
    }

    .board__title {
        display: none;
    }

    .board__name {
        display: none;
    }

    .board__short {
        display: inline;
    }

    .board__team {
        gap: var(--space-2);
        font-size: 0.9375rem;
    }

    .board__goals {
        font-size: 1.5rem;
    }

    .board__clock .num {
        font-size: 1.125rem;
    }
}

@media (max-width: 420px) {
    .board__scorers {
        display: none;
    }

    .board__crest,
    .board__badge {
        width: 26px;
        height: 26px;
    }
}
</style>
