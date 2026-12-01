import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const USAGE = `Manage Mekalista Creator invitations in the linked Supabase project.

  npm run invite -- --label "Arif"            Create an invitation and print its link
  npm run invite -- --list                    List recent invitations and their status
  npm run invite -- --revoke <link|token|id>  Revoke an unused invitation

Options:
  --site <url>   Site origin for printed links (default: $SITE_URL or http://localhost:5173)
`

const { values } = parseArgs({
    options: {
        label: { type: 'string' },
        list: { type: 'boolean' },
        revoke: { type: 'string' },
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

const STATUS_SQL = `case
    when revoked_at is not null then 'revoked'
    when used_at is not null then 'used'
    when expires_at is not null and expires_at <= now() then 'expired'
    when activated_at is null then 'not opened'
    else 'open' end`

if (values.help || (!values.label && !values.list && !values.revoke)) {
    console.log(USAGE)
    process.exit(0)
}

if (values.list) {
    console.log(runSql(`select id, label, ${STATUS_SQL} as status, created_at::date as created, expires_at, used_at, player_id from public.player_invitations order by created_at desc limit 30;`))
    process.exit(0)
}

if (values.revoke) {
    const raw = values.revoke.trim()
    const token = raw.includes('/register/') ? raw.split('/register/')[1]!.split(/[?#]/)[0]! : raw
    const where = /^[0-9a-f-]{36}$/i.test(token) ? `id = ${literal(token)}` : `token_hash = ${literal(sha256(token))}`
    const output = runSql(`update public.player_invitations set revoked_at = now() where ${where} and used_at is null and revoked_at is null returning id, label;`)
    if (!output.includes('│') || /\(0 rows\)/.test(output) || output.trim().split('\n').length <= 4) fail('No unused invitation matched. It may already be used or revoked.')
    console.log(output)
    console.log('✓ Invitation revoked.')
    process.exit(0)
}

const label = values.label?.trim() ?? ''
if (!label || label.length > 60) fail('Give the invitation a label of 1–60 characters, e.g. --label "Arif".')
const token = randomBytes(32).toString('base64url')
runSql(`insert into public.player_invitations (token_hash, label) values (${literal(sha256(token))}, ${literal(label)});`)
const site = (values.site ?? process.env.SITE_URL ?? 'http://localhost:5173').replace(/\/$/, '')
console.log(`✓ Invitation created for ${label}.`)
console.log(`\n  ${site}/register/${token}\n`)
console.log('Send this link privately. It expires 24 hours after it is first opened and works once.')
console.log('The token is not stored anywhere, so save the link now if you need it again.')
