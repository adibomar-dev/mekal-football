import { LiveMatch } from '../simulation/live/liveMatch'
import type { LiveCommand, LiveSetup } from '../simulation/live/types'

export type WorkerRequest =
    | { id: number; kind: 'init'; setup: LiveSetup }
    | { id: number; kind: 'advance'; until: number }
    | { id: number; kind: 'resume' }
    | { id: number; kind: 'command'; command: LiveCommand }

let match: LiveMatch | null = null

const reply = (id: number, payload: Record<string, unknown>) => self.postMessage({ id, ...payload })

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
    try {
        if (data.kind === 'init') {
            match = new LiveMatch(data.setup)
            reply(data.id, { ok: true, roster: match.roster, chunk: match.advance(0) })
            return
        }
        if (!match) throw new Error('No match in progress.')
        if (data.kind === 'advance') reply(data.id, { ok: true, chunk: match.advance(data.until) })
        else if (data.kind === 'resume') {
            match.resumeSecondHalf()
            reply(data.id, { ok: true, chunk: match.advance(match.time) })
        } else reply(data.id, { ok: true, result: match.command(data.command), chunk: match.advance(match.time) })
    } catch (error) {
        reply(data.id, { ok: false, message: error instanceof Error ? error.message : 'The match engine stopped.' })
    }
}
