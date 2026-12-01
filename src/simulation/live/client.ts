import type { WorkerRequest } from '../../workers/liveMatch.worker'
import type { Chunk, CommandResult, LiveCommand, LiveSetup, RosterEntry } from './types'

type Pending = { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }
type Request = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never

// Main-thread handle for the match worker. One worker per match; terminate() frees it.
export const createLiveClient = () => {
    const worker = new Worker(new URL('../../workers/liveMatch.worker.ts', import.meta.url), { type: 'module' })
    const pending = new Map<number, Pending>()
    let nextId = 1
    let closed = false

    worker.onmessage = ({ data }: MessageEvent<{ id: number; ok: boolean; message?: string } & Record<string, unknown>>) => {
        const request = pending.get(data.id)
        if (!request) return
        pending.delete(data.id)
        if (data.ok) request.resolve(data)
        else request.reject(new Error(data.message ?? 'The match engine stopped.'))
    }
    worker.onerror = () => {
        pending.forEach((request) => request.reject(new Error('The match engine stopped unexpectedly.')))
        pending.clear()
    }

    const send = (request: Request) =>
        new Promise<Record<string, unknown>>((resolve, reject) => {
            if (closed) return reject(new Error('The match was closed.'))
            const id = nextId++
            pending.set(id, { resolve, reject })
            worker.postMessage(JSON.parse(JSON.stringify({ ...request, id })))
        })

    return {
        init: async (setup: LiveSetup) => {
            const data = await send({ kind: 'init', setup })
            return { roster: data.roster as RosterEntry[], chunk: data.chunk as Chunk }
        },
        advance: async (until: number) => (await send({ kind: 'advance', until })).chunk as Chunk,
        resume: async () => (await send({ kind: 'resume' })).chunk as Chunk,
        command: async (command: LiveCommand) => {
            const data = await send({ kind: 'command', command })
            return { result: data.result as CommandResult, chunk: data.chunk as Chunk }
        },
        terminate: () => {
            closed = true
            pending.forEach((request) => request.reject(new Error('The match was closed.')))
            pending.clear()
            worker.terminate()
        }
    }
}

export type LiveClient = ReturnType<typeof createLiveClient>
