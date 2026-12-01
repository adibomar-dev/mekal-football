import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const USAGE = `Manage Mekalista Creator invitations in the linked Supabase project.

  npm run invite -- --label "Arif"                      Create a single-use invitation and print its link
  npm run invite -- --batch "Trial day Dec"             Create a reusable batch link (unlimited, no expiry)
      [--limit 25] [--expires 2026-12-31]               ...with an optional registration limit and expiry date
  npm run invite -- --list                              List recent invitations, usage and status
  npm run invite -- --submissions <link|token|id>       List the players registered through an invitation
  npm run invite -- --revoke <link|token|id>            Revoke an unused invitation, or close a batch link
  npm run invite -- --reopen <link|token|id>            Reactivate a closed batch link

Options:
  --site <url>   Site origin for printed links (default: $SITE_URL or http://localhost:5173)
`

const { values } = parseArgs({
    options: {
        label: { type: 'string' },
        batch: { type: 'string' },
        limit: { type: 'string' },
        expires: { type: 'string' },
        list: { type: 'boolean' },
        submissions: { type: 'string' },
        revoke: { type: 'string' },
        reopen: { type: 'string' },
        site: { type: 'string' },
        help: { type: 'boolean' }
    }
})

const fail = (message: string): never => {
    console.error(`✗ ${message}`)
    process.exit(1)
}

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

const runSql = (sql: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'mekal-invite-'))
    const file = join(dir, 'query.sql')
    writeFileSync(file, sql)
    try {
        return execFileSync('supabase', ['db', 'query', '--linked', '-f', file, '-o', 'table'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (cause) {
        const stderr = (cause as { stderr?: string }).stderr ?? String(cause)
        return fail(stderr.match(/ERROR:\s+\w+:\s+([^\n"\\]+)/)?.[1] ?? stderr.trim())
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
}

const noRows = (output: string) => !output.includes('│') || /\(0 rows\)/.test(output) || output.trim().split('\n').length <= 4

/** Accepts a full link, a raw token or an invitation id and returns a SQL condition on player_invitations. */
const invitationWhere = (raw: string) => {
    const value = raw.trim()
    const token = value.includes('/register/') ? value.split('/register/')[1]!.split(/[?#]/)[0]! : value
    return /^[0-9a-f-]{36}$/i.test(token) ? `id = ${literal(token)}` : `token_hash = ${literal(sha256(token))}`
}

const STATUS_SQL = `case
    when kind = 'batch' and revoked_at is not null then 'closed'
    when kind = 'batch' and expires_at is not null and expires_at <= now() then 'expired'
    when kind = 'batch' and max_registrations is not null and registration_count >= max_registrations then 'full'
    when kind = 'batch' then 'open'
    when revoked_at is not null then 'revoked'
    when used_at is not null then 'used'
    when expires_at is not null and expires_at <= now() then 'expired'
    when activated_at is null then 'not opened'
    else 'open' end`

const printLink = (token: string) => {
    const site = (values.site ?? process.env.SITE_URL ?? 'http://localhost:5173').replace(/\/$/, '')
    console.log(`\n  ${site}/register/${token}\n`)
    console.log('Copy the link now: the token is not stored anywhere, so it cannot be shown again.')
}

const actions = [values.label, values.batch, values.list, values.submissions, values.revoke, values.reopen].filter((value) => value !== undefined && value !== false)
if (values.help || actions.length !== 1) {
    console.log(USAGE)
    process.exit(values.help || actions.length === 0 ? 0 : 1)
}

if ((values.limit !== undefined || values.expires !== undefined) && values.batch === undefined) fail('--limit and --expires only apply to --batch links.')

if (values.list) {
    console.log(runSql(`select id, kind, label, ${STATUS_SQL} as status,
    registration_count || coalesce('/' || max_registrations, '') as registrations,
    created_at::date as created, expires_at
from public.player_invitations order by created_at desc limit 30;`))
    process.exit(0)
}

if (values.submissions) {
    const where = invitationWhere(values.submissions)
    const output = runSql(`select p.name, p.position, p.status, p.is_published as published, p.submitted_at
from public.players p join public.player_invitations i on i.id = p.invitation_id
where i.${where} order by p.submitted_at;`)
    if (noRows(output)) fail('No submissions for that invitation yet, or it does not exist.')
    console.log(output)
    process.exit(0)
}

if (values.revoke) {
    const where = invitationWhere(values.revoke)
    const output = runSql(`update public.player_invitations set revoked_at = now()
where ${where} and revoked_at is null and (kind = 'batch' or used_at is null) returning id, kind, label;`)
    if (noRows(output)) fail('No open invitation matched. It may already be used, revoked or closed.')
    console.log(output)
    console.log('✓ Invitation closed. Players already registered are not affected.')
    process.exit(0)
}

if (values.reopen) {
    const where = invitationWhere(values.reopen)
    const output = runSql(`update public.player_invitations set revoked_at = null
where ${where} and kind = 'batch' and revoked_at is not null returning id, label, registration_count, max_registrations, expires_at;`)
    if (noRows(output)) fail('No closed batch link matched. Only batch links can be reactivated.')
    console.log(output)
    console.log('✓ Batch link reactivated. Its limit and expiry still apply.')
    process.exit(0)
}

if (values.batch !== undefined) {
    const name = values.batch.trim()
    if (!name || name.length > 60) fail('Give the campaign a name of 1–60 characters, e.g. --batch "Trial day Dec".')
    let limit = 'null'
    if (values.limit !== undefined) {
        const parsed = Number(values.limit)
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10000) fail('--limit must be a whole number from 1 to 10000.')
        limit = String(parsed)
    }
    let expires = 'null'
    if (values.expires !== undefined) {
        // A bare date means the end of that day in Malaysia time.
        const raw = values.expires.trim()
        const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59+08:00` : raw)
        if (Number.isNaN(date.getTime())) fail('--expires must be a date such as 2026-12-31 or an ISO timestamp.')
        if (date.getTime() <= Date.now()) fail('--expires must be in the future.')
        expires = literal(date.toISOString())
    }
    const token = randomBytes(32).toString('base64url')
    runSql(`insert into public.player_invitations (token_hash, label, kind, max_registrations, expires_at)
values (${literal(sha256(token))}, ${literal(name)}, 'batch', ${limit}, ${expires});`)
    console.log(`✓ Batch link created for "${name}".`)
    console.log(`  Limit: ${limit === 'null' ? 'unlimited' : `${limit} players`} · Expires: ${expires === 'null' ? 'never' : new Date(expires.slice(1, -1)).toLocaleString()}`)
    printLink(token)
    console.log('Anyone with this link can register a player until it is closed, full or expired. Each registration still needs approval.')
    process.exit(0)
}

const label = values.label?.trim() ?? ''
if (!label || label.length > 60) fail('Give the invitation a label of 1–60 characters, e.g. --label "Arif".')
const token = randomBytes(32).toString('base64url')
runSql(`insert into public.player_invitations (token_hash, label) values (${literal(sha256(token))}, ${literal(label)});`)
console.log(`✓ Invitation created for ${label}.`)
printLink(token)
console.log('Send this link privately. It expires 24 hours after it is first opened and works once.')
