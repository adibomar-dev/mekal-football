import type { Frame, MatchEvent, RosterEntry } from '../simulation/live/types.js'
import type { PlayerStats, TeamStats } from '../simulation/live/stats.js'
import type { TeamTactics } from '../simulation/tactics.js'
import type { HighlightWindow } from './highlights.js'

export interface MatchRecord {
    id: string
    date: string
    seed: number
    mode: string
    opponent: { id: string; name: string; short: string; colour: string }
    kits: { home: string; homeKeeper: string; away: string; awayKeeper: string }
    score: { home: number; away: number }
    formation: { home: string; away: string }
    tactics: TeamTactics
    roster: RosterEntry[]
    teams: Record<'home' | 'away', TeamStats>
    players: PlayerStats[]
    playerOfTheMatch: { id: string; name: string; rating: number; side: 'home' | 'away' } | null
    events: MatchEvent[]
    playstyles: { playerId: string; playstyle: string; opportunities: number; activations: number }[]
    hasHighlights: boolean
}

export interface HighlightRecord {
    id: string
    windows: HighlightWindow[]
    frames: Frame[]
    events: MatchEvent[]
}

const DB = 'mekal-xi'
const VERSION = 1
const SUMMARY_LIMIT = 50
const HIGHLIGHT_LIMIT = 8

const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('This browser cannot store match history.'))
        const request = indexedDB.open(DB, VERSION)
        request.onupgradeneeded = () => {
            const db = request.result
            if (!db.objectStoreNames.contains('matches')) db.createObjectStore('matches', { keyPath: 'id' })
            if (!db.objectStoreNames.contains('highlights')) db.createObjectStore('highlights', { keyPath: 'id' })
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('Match history is unavailable.'))
    })

const run = async <T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T> | T) => {
    const db = await open()
    try {
        const tx = db.transaction(stores, mode)
        const result = await work(tx)
        await new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error ?? new Error('Match history could not be updated.'))
            tx.onabort = () => reject(tx.error ?? new Error('Match history could not be updated.'))
        })
        return result
    } finally {
        db.close()
    }
}

const request = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
})

export const listMatches = async (): Promise<MatchRecord[]> => {
    try {
        const all = await run(['matches'], 'readonly', (tx) => request(tx.objectStore('matches').getAll() as IDBRequest<MatchRecord[]>))
        return all.sort((a, b) => b.date.localeCompare(a.date))
    } catch {
        return []
    }
}

export const getHighlights = async (id: string) => {
    try {
        return (await run(['highlights'], 'readonly', (tx) => request(tx.objectStore('highlights').get(id) as IDBRequest<HighlightRecord | undefined>))) ?? null
    } catch {
        return null
    }
}

const isQuota = (error: unknown) => error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')

// Saves a finished match. Older summaries beyond 50 and highlight data beyond the latest 8 matches are removed.
export const saveMatch = async (record: MatchRecord, highlights: HighlightRecord | null): Promise<{ ok: boolean; message: string | null }> => {
    const write = async (withHighlights: boolean) => {
        await run(['matches', 'highlights'], 'readwrite', async (tx) => {
            const matches = tx.objectStore('matches')
            const store = tx.objectStore('highlights')
            matches.put({ ...record, hasHighlights: withHighlights && Boolean(highlights) })
            if (withHighlights && highlights) store.put(highlights)
            const all = (await request(matches.getAll() as IDBRequest<MatchRecord[]>)).sort((a, b) => b.date.localeCompare(a.date))
            all.slice(SUMMARY_LIMIT).forEach((old) => {
                matches.delete(old.id)
                store.delete(old.id)
            })
            all.slice(0, SUMMARY_LIMIT).filter((item) => item.hasHighlights).slice(HIGHLIGHT_LIMIT).forEach((old) => {
                store.delete(old.id)
                matches.put({ ...old, hasHighlights: false })
            })
        })
    }
    try {
        await write(true)
        return { ok: true, message: null }
    } catch (error) {
        if (!isQuota(error)) return { ok: false, message: 'This result could not be saved to your match history.' }
        try {
            await write(false)
            return { ok: true, message: 'Storage is nearly full, so highlights for this match were not kept.' }
        } catch {
            return { ok: false, message: 'Storage is full, so this result could not be saved.' }
        }
    }
}

export const deleteMatch = (id: string) =>
    run(['matches', 'highlights'], 'readwrite', (tx) => {
        tx.objectStore('matches').delete(id)
        tx.objectStore('highlights').delete(id)
    })

export const clearHistory = () =>
    run(['matches', 'highlights'], 'readwrite', (tx) => {
        tx.objectStore('matches').clear()
        tx.objectStore('highlights').clear()
    })
