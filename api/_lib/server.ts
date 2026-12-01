import { createHash, randomBytes } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const PHOTO_BUCKET = 'player-uploads'
export const PRIVATE_PHOTO_PREFIX = 'uploads/'

let client: SupabaseClient | undefined

export const adminClient = () => {
    if (client) return client

    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    const key = process.env.SUPABASE_SECRET_KEY

    if (!url || !key) {
        throw new Error('Supabase server credentials are not configured.')
    }

    if (!key.startsWith('sb_secret_')) {
        throw new Error('Invalid Supabase secret key format.')
    }

    client = createClient(url, key, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        },
    })

    return client
}

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export const isTokenShape = (token: unknown): token is string => typeof token === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(token)

export const newToken = () => randomBytes(32).toString('base64url')

const clientIp = (request: Request) => {
    if (!process.env.VERCEL) return 'local'
    return request.headers.get('x-real-ip') || request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}

export const clientKey = (request: Request) => sha256(clientIp(request)).slice(0, 32)

const hitLimit = async (key: string, limit: number, windowSeconds: number) => {
    const { data, error } = await adminClient().rpc('hit_rate_limit', { p_key: key, p_limit: limit, p_window: `${windowSeconds} seconds` })
    if (error) throw error
    return data === true
}

export const allowRequest = (request: Request, action: string, limit: number, windowSeconds: number) => hitLimit(`${action}:${clientKey(request)}`, limit, windowSeconds)

/** Rate limit shared by everyone using one invitation, so a leaked batch link cannot be flooded from many addresses. */
export const allowInvitation = (token: string, action: string, limit: number, windowSeconds: number) => hitLimit(`${action}:${sha256(token).slice(0, 32)}`, limit, windowSeconds)

export const isSubmissionKey = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

export type InvitationStatus = 'valid' | 'invalid' | 'expired' | 'revoked' | 'used' | 'closed' | 'full'
export type InvitationKind = 'individual' | 'batch'

export const openInvitation = async (token: string, durationHours: number) => {
    const { data, error } = await adminClient().rpc('open_player_invitation', { p_token_hash: sha256(token), p_duration: `${durationHours} hours` })
    if (error) throw error
    const row = (Array.isArray(data) ? data[0] : data) as { status: InvitationStatus; expires_at: string | null; kind?: InvitationKind | null } | undefined
    return { status: row?.status ?? 'invalid', expiresAt: row?.expires_at ?? null, kind: row?.kind ?? null }
}
