<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { clearHistory, deleteMatch, listMatches, type MatchRecord } from '@/match/history'

const emit = defineEmits<{ open: [record: MatchRecord]; back: [] }>()

const records = ref<MatchRecord[]>([])
const loading = ref(true)
const confirmClear = ref(false)
const error = ref<string | null>(null)

const load = async () => {
    loading.value = true
    records.value = await listMatches()
    loading.value = false
}

const remove = async (id: string) => {
    try {
        await deleteMatch(id)
        await load()
    } catch {
        error.value = 'That result could not be deleted.'
    }
}

const clearAll = async () => {
    if (!confirmClear.value) return void (confirmClear.value = true)
    try {
        await clearHistory()
        confirmClear.value = false
        await load()
    } catch {
        error.value = 'History could not be cleared.'
    }
}

const date = (value: string) => new Date(value).toLocaleString('en-MY', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const result = (record: MatchRecord) => (record.score.home > record.score.away ? 'W' : record.score.home < record.score.away ? 'L' : 'D')

onMounted(load)
</script>

<template>
    <section class="history" aria-labelledby="history-title">
        <header class="history__head">
            <button class="history__back" type="button" @click="emit('back')">‹ Back</button>
            <h2 id="history-title">Match history</h2>
            <p>Stored on this device and browser only. The latest 50 results are kept; highlights for the latest 8.</p>
        </header>
        <p v-if="loading" class="history__muted" role="status">Loading…</p>
        <ul v-else-if="records.length" class="history__list">
            <li v-for="record in records" :key="record.id">
                <button type="button" class="history__row" @click="emit('open', record)">
                    <span class="history__result" :class="`is-${result(record)}`">{{ result(record) }}</span>
                    <span class="history__match"><strong>Mekal FC {{ record.score.home }}–{{ record.score.away }} {{ record.opponent.name }}</strong><small>{{ date(record.date) }}<template v-if="record.playerOfTheMatch"> · POTM {{ record.playerOfTheMatch.name }} {{ record.playerOfTheMatch.rating.toFixed(1) }}</template><template v-if="record.hasHighlights"> · highlights</template></small></span>
                </button>
                <button type="button" class="history__delete" :aria-label="`Delete result against ${record.opponent.name}`" @click="remove(record.id)">Delete</button>
            </li>
        </ul>
        <p v-else class="history__muted">No matches yet. Results appear here after full-time.</p>
        <footer v-if="records.length" class="history__foot">
            <button type="button" class="history__clear" :class="{ 'is-danger': confirmClear }" @click="clearAll">{{ confirmClear ? 'Tap again to delete all results' : 'Clear history' }}</button>
            <button v-if="confirmClear" type="button" class="history__back" @click="confirmClear = false">Cancel</button>
        </footer>
        <p v-if="error" class="history__error" role="alert">{{ error }}</p>
    </section>
</template>

<style scoped>
.history {
    display: grid;
    gap: var(--space-4);
}

.history__head {
    display: grid;
    gap: var(--space-1);
}

.history__head h2 {
    font-size: 1.25rem;
    font-weight: 800;
}

.history__head p,
.history__muted {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.history__back,
.history__delete,
.history__clear {
    justify-self: start;
    min-height: 36px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    cursor: pointer;
}

.history__list {
    display: grid;
    list-style: none;
}

.history__list li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    border-bottom: 1px solid var(--c-line);
}

.history__row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex: 1;
    min-width: 0;
    min-height: 56px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.history__result {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 4px;
    background: var(--c-surface-raised);
    font-size: 0.75rem;
    font-weight: 900;
}

.history__result.is-W {
    background: var(--fit-good);
    color: #090b0e;
}

.history__result.is-L {
    background: var(--c-danger);
    color: #090b0e;
}

.history__match {
    display: grid;
    min-width: 0;
    font-size: var(--fs-small);
}

.history__match small {
    color: var(--c-text-faint);
}

.history__clear.is-danger,
.history__error {
    color: var(--c-danger);
}

.history__foot {
    display: flex;
    gap: var(--space-4);
}

.history button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}
</style>
