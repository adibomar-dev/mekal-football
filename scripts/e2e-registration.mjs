// End-to-end registration checks against the linked Supabase project. Creates TEST invitations/players and removes them afterwards.
// Usage: npm run test:e2e   (E2E_BASE=https://preview-url npm run test:e2e to target a deployment)
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(process.cwd() + '/package.json')
const { createClient } = require('@supabase/supabase-js')
const sharp = require('sharp')

const BASE = process.env.E2E_BASE ?? "http://localhost:5199"
const bypass = process.env.E2E_BYPASS
if (bypass) {
    const nativeFetch = globalThis.fetch
    globalThis.fetch = (url, init = {}) => (String(url).startsWith(BASE) ? nativeFetch(url, { ...init, headers: { ...(init.headers ?? {}), "x-vercel-protection-bypass": bypass } }) : nativeFetch(url, init))
}
const env = Object.fromEntries(readFileSync('.env', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]))
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } })
const anon = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const sha = (v) => createHash('sha256').update(v).digest('hex')
const results = []
const check = (name, ok, detail = '') => {
    results.push({ name, ok })
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

const created = { invitations: [], players: [], paths: [] }
let submitCount = 0

const invite = async (label) => {
    const token = randomBytes(32).toString('base64url')
    const { data, error } = await admin.rpc('hit_rate_limit', { p_key: 'noop', p_limit: 1000, p_window: '1 second' })
    void data
    if (error) throw error
    const insert = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/rpc/hit_rate_limit`, { method: 'HEAD' })
    void insert
    return { token, label }
}

const sql = async (query) => {
    const { execFileSync } = await import('node:child_process')
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const dir = mkdtempSync(join(tmpdir(), 'e2e-'))
    writeFileSync(join(dir, 'q.sql'), query)
    try {
        for (let attempt = 1; ; attempt++) {
            try {
                return execFileSync('supabase', ['db', 'query', '--linked', '-f', join(dir, 'q.sql'), '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
            } catch (error) {
                if (attempt >= 3) throw error
                await new Promise((resolve) => setTimeout(resolve, 4000))
            }
        }
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
}

const createInvitation = async (label, extra = '') => {
    const token = randomBytes(32).toString('base64url')
    await sql(`insert into public.player_invitations (token_hash, label${extra ? ', revoked_at' : ''}) values ('${sha(token)}', '${label}'${extra ? `, ${extra}` : ''});`)
    created.invitations.push(sha(token))
    return token
}

const openInv = async (token) => (await fetch(`${BASE}/api/invitation?token=${token}`)).json()

const attrs = (o = {}) => ({ pac: 40, sho: 40, pas: 40, dri: 40, def: 40, phy: 40, ...o })

const resetLimits = () => sql(`delete from public.request_limits where key like 'register:%' or key like 'register-invite:%' or key like 'invitation:%';`)

const submit = async (token, payload, photo) => {
    await resetLimits()
    const form = new FormData()
    form.set('token', token)
    form.set('submissionKey', crypto.randomUUID())
    form.set('payload', JSON.stringify(payload))
    if (photo) form.set('photo', new Blob([photo.buffer], { type: photo.type }), photo.name)
    const post = () => fetch(`${BASE}/api/register`, { method: 'POST', body: form })
    const response = await post().catch((error) => (['EPIPE', 'ECONNRESET', 'UND_ERR_SOCKET'].includes(error.cause?.code) ? post() : Promise.reject(error)))
    return { status: response.status, body: await response.json().catch(() => ({})) }
}

const playerByInvitation = async (token) => {
    const { data: inv } = await admin.rpc('hit_rate_limit', { p_key: 'noop2', p_limit: 1000, p_window: '1 second' }).then(() => ({ data: null }))
    void inv
    const out = JSON.parse(await sql(`select p.* from public.players p join public.player_invitations i on i.player_id = p.id where i.token_hash = '${sha(token)}';`))
    return out.rows?.[0] ?? out[0] ?? null
}

const base = (o = {}) => ({ fullName: 'E2E Test Player', displayName: 'E2E Test', stateOfOrigin: 'selangor', position: 'ST', secondaryPositions: ['CF'], preferredFoot: 'right', shirtNumber: 99, attributes: attrs({ sho: 85, pac: 80, dri: 75 }), playstyles: ['clinical-finisher'], ...o })

const jpeg = await sharp({ create: { width: 1200, height: 1500, channels: 3, background: '#4a6' } }).composite([{ input: Buffer.from('<svg width="600" height="900"><rect width="600" height="900" fill="#a22"/><circle cx="300" cy="200" r="150" fill="#eb9"/></svg>'), left: 300, top: 400 }]).jpeg({ quality: 90 }).withMetadata({ exif: { IFD0: { Copyright: 'e2e-secret-metadata' } } }).toBuffer()
const pngCutout = await sharp({ create: { width: 960, height: 1200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: Buffer.from('<svg width="500" height="900"><rect width="500" height="900" fill="#226"/></svg>'), left: 230, top: 300 }]).png().toBuffer()

try {
    await resetLimits()
    const tOut = await createInvitation('TEST e2e outfield photo')
    const tKeeper = await createInvitation('TEST e2e goalkeeper')
    const tCutout = await createInvitation('TEST e2e cutout photo')
    const tRace = await createInvitation('TEST e2e concurrency')
    const tRevoked = await createInvitation('TEST e2e revoked', 'now()')

    const opened = await openInv(tOut)
    const hours = (new Date(opened.expiresAt) - Date.now()) / 3600e3
    check('invitation activates with a 24 hour window', opened.status === 'valid' && hours > 23.9 && hours <= 24, `${hours.toFixed(2)}h`)
    const reopened = await openInv(tOut)
    check('re-opening keeps the original expiry', reopened.expiresAt === opened.expiresAt)
    check('unknown token is invalid', (await openInv(randomBytes(32).toString('base64url'))).status === 'invalid')
    check('revoked token is reported', (await openInv(tRevoked)).status === 'revoked')
    check('revoked token cannot submit', (await submit(tRevoked, base())).status === 410)

    const over = await submit(tOut, base({ attributes: attrs({ pac: 99, sho: 99, pas: 99, dri: 99, def: 41 }), playstyles: [] }))
    check('over-budget build is rejected (501 PP)', over.status === 422, JSON.stringify(over.body.details ?? over.body))
    const locked = await submit(tOut, base({ attributes: attrs({ sho: 80 }) }))
    check('unmet playstyle requirement is rejected', locked.status === 422)
    const badPhoto = await submit(tOut, base(), { buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), type: 'image/png', name: 'evil.png' })
    check('SVG disguised as PNG is rejected', badPhoto.status === 422, badPhoto.body.error)
    check('rejected submissions did not consume the invitation', (await openInv(tOut)).status === 'valid')

    const tampered = { ...base(), overall: 99, pointsRemaining: 500, isPublished: true, is_published: true, rarity: 'og' }
    const ok = await submit(tOut, tampered, { buffer: jpeg, type: 'image/jpeg', name: 'photo.jpg' })
    check('outfield player with photo submits', ok.status === 201, JSON.stringify(ok.body))
    const outRow = await playerByInvitation(tOut)
    created.players.push(outRow?.id)
    if (outRow?.avatar_path) created.paths.push(outRow.avatar_path)
    check('new player is unpublished', outRow?.is_published === false)
    check('server recalculated OVR and points (tampering ignored)', outRow?.overall_rating === ok.body.player?.overall && outRow?.overall_rating !== 99 && outRow?.points_remaining === 500 - (50 + 65 + 40) - 60, `ovr ${outRow?.overall_rating}, remaining ${outRow?.points_remaining}`)
    check('stored build matches', outRow?.sho === 85 && outRow?.traits?.[0] === 'clinical-finisher' && outRow?.build_version === 1 && outRow?.player_type === 'outfield')
    const stored = await admin.storage.from('player-uploads').download(outRow.avatar_path)
    const storedMeta = await sharp(Buffer.from(await stored.data.arrayBuffer())).metadata()
    check('photo stored privately as WebP without metadata', storedMeta.format === 'webp' && !storedMeta.exif, `${storedMeta.width}x${storedMeta.height}, ${Math.round(stored.data.size / 1024)}KB from ${Math.round(jpeg.length / 1024)}KB`)
    check('used invitation cannot submit again', (await submit(tOut, base())).status === 410)
    check('used invitation reports used', (await openInv(tOut)).status === 'used')

    await openInv(tKeeper)
    const gk = await submit(tKeeper, base({ displayName: 'E2E Keeper', position: 'GK', secondaryPositions: [], attributes: attrs({ pac: 85, dri: 85, sho: 80 }), playstyles: ['quick-reflexes', 'safe-hands'] }))
    check('goalkeeper without photo submits', gk.status === 201, JSON.stringify(gk.body))
    const gkRow = await playerByInvitation(tKeeper)
    created.players.push(gkRow?.id)
    check('goalkeeper stored with keeper type, no photo', gkRow?.player_type === 'goalkeeper' && gkRow?.avatar_path === null && gkRow?.traits?.join() === 'quick-reflexes,safe-hands')
    const gkOutfieldStyle = await submit(await createInvitation('TEST e2e gk invalid'), base({ position: 'GK', secondaryPositions: [], playstyles: ['clinical-finisher'], attributes: attrs({ sho: 90 }) }))
    check('goalkeeper cannot buy outfield playstyles', gkOutfieldStyle.status === 422)

    await openInv(tCutout)
    const cut = await submit(tCutout, base({ displayName: 'E2E Cutout', position: 'CM', secondaryPositions: [], attributes: attrs({ pas: 85 }), playstyles: ['playmaker'] }), { buffer: pngCutout, type: 'image/png', name: 'cutout.png' })
    check('cutout photo player submits', cut.status === 201, JSON.stringify(cut.body))
    const cutRow = await playerByInvitation(tCutout)
    created.players.push(cutRow?.id)
    if (cutRow?.avatar_path) created.paths.push(cutRow.avatar_path)
    const cutMeta = await sharp(Buffer.from(await (await admin.storage.from('player-uploads').download(cutRow.avatar_path)).data.arrayBuffer())).metadata()
    check('transparency preserved after server re-encode', cutMeta.hasAlpha === true && cutMeta.format === 'webp')

    await openInv(tRace)
    const race = await Promise.all([1, 2, 3].map((n) => submit(tRace, base({ displayName: `E2E Race ${n}` }))))
    const statuses = race.map((r) => r.status).sort()
    check('concurrent submissions: exactly one succeeds', statuses.filter((s) => s === 201).length === 1 && statuses.filter((s) => s === 410).length === 2, statuses.join(','))
    const raceRow = await playerByInvitation(tRace)
    created.players.push(raceRow?.id)

    const slug = outRow.slug
    const anonRead = await anon.from('players').select('slug').eq('slug', slug)
    check('unpublished player hidden from public API', (anonRead.data ?? []).length === 0)
    const anonList = await anon.from('players').select('id', { count: 'exact', head: true })
    check('public count excludes test players', anonList.count === 8, `count ${anonList.count}`)
    check('unpublished photo not served', (await fetch(`${BASE}/api/player-photo?slug=${slug}`)).status === 404)
    const anonStorage = await anon.storage.from('player-uploads').download(outRow.avatar_path)
    check('private bucket blocks the public', Boolean(anonStorage.error))
    const anonPublish = await anon.from('players').update({ is_published: true }).eq('id', outRow.id).select()
    check('public cannot publish a player', Boolean(anonPublish.error) || (anonPublish.data ?? []).length === 0)

    await sql(`update public.players set is_published = true where id = '${outRow.id}';`)
    const published = await anon.from('players').select('slug').eq('slug', slug)
    check('published player becomes public', (published.data ?? []).length === 1)
    const photo = await fetch(`${BASE}/api/player-photo?slug=${slug}`)
    check('published photo served', photo.status === 200 && photo.headers.get('content-type') === 'image/webp' && photo.headers.get('cache-control')?.startsWith('private'), photo.headers.get('cache-control'))
    await sql(`update public.players set is_published = false where id = '${outRow.id}';`)
    check('unpublishing hides player again', ((await anon.from('players').select('slug').eq('slug', slug)).data ?? []).length === 0)
    check('unpublishing stops new photo access', (await fetch(`${BASE}/api/player-photo?slug=${slug}`)).status === 404)
} catch (error) {
    console.log('ERROR', error)
} finally {
    if (!process.env.E2E_KEEP) {
        const ids = created.players.filter(Boolean)
        if (created.paths.length) await admin.storage.from('player-uploads').remove(created.paths)
        await sql(`delete from public.player_invitations where token_hash in (${created.invitations.map((h) => `'${h}'`).join(',')}); ${ids.length ? `delete from public.players where id in (${ids.map((id) => `'${id}'`).join(',')});` : ''}`)
        const left = JSON.parse(await sql(`select (select count(*) from public.players) as players, (select count(*) from public.player_invitations where label like 'TEST e2e%') as invitations;`))
        console.log('cleanup:', JSON.stringify(left.rows ?? left))
    }
    console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`)
}
