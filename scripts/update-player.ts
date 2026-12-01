import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { PLAYSTYLES } from '../src/constants/playstyles.ts'
import { MALAYSIAN_STATES } from '../src/constants/malaysian-states.ts'
import { POSITIONS } from '../src/types/player.ts'

const USAGE = `Update a Mekalista's profile details in the linked Supabase project.

  npm run player -- <slug> [options]
  npm run player -- <slug> --show
  npm run player -- --list

Options (use "none" to clear a value):
  --state <id>            State or federal territory, e.g. selangor
  --secondary <codes>     Secondary positions, e.g. LW,RW (max 4)
  --traits <ids>          Playstyles, e.g. clinical-finisher,quick-burst
  --add-traits <ids>      Add playstyles to the existing ones
  --remove-traits <ids>   Remove playstyles from the existing ones
  --full-name <text>      Full name
  --height <cm>           Height in cm, e.g. 175
  --joined <year>         Year they joined Mekal, e.g. 2021
  --club <text>           Favourite club
  --idol <text>           Favourite player
  --quote <text>          Short quote, up to 140 characters
  --dry-run               Run the update inside a transaction and roll it back
`

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        state: { type: 'string' },
        secondary: { type: 'string' },
        traits: { type: 'string' },
        'add-traits': { type: 'string' },
        'remove-traits': { type: 'string' },
        'full-name': { type: 'string' },
        height: { type: 'string' },
        joined: { type: 'string' },
        club: { type: 'string' },
        idol: { type: 'string' },
        quote: { type: 'string' },
        show: { type: 'boolean' },
        list: { type: 'boolean' },
        'dry-run': { type: 'boolean' },
        help: { type: 'boolean' }
    }
})

const fail = (message: string): never => {
    console.error(`✗ ${message}`)
    process.exit(1)
}

const NONE = 'none'
const STATE_IDS = new Set<string>(MALAYSIAN_STATES.map((state) => state.id))
const TRAIT_IDS = new Set<string>(PLAYSTYLES.map((playstyle) => playstyle.id))
const POSITION_CODES = new Set<string>(POSITIONS)

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`
const list = (raw: string) => [...new Set(raw.split(',').map((item) => item.trim()).filter(Boolean))]
const textArray = (items: string[], type: string) => (items.length ? `array[${items.map(literal).join(', ')}]::${type}[]` : `'{}'::${type}[]`)

const checkAll = (items: string[], valid: Set<string>, label: string) => {
    const unknown = items.filter((item) => !valid.has(item))
    if (unknown.length) fail(`Unknown ${label}: ${unknown.join(', ')}. Run "npm run player -- --list" to see valid values.`)
    return items
}

const optionalText = (raw: string | undefined, max: number, label: string) => {
    if (raw === undefined) return undefined
    const value = raw.trim()
    if (!value || value === NONE) return 'null'
    if (value.length > max) fail(`${label} must be ${max} characters or fewer.`)
    return literal(value)
}

const optionalNumber = (raw: string | undefined, min: number, max: number, label: string) => {
    if (raw === undefined) return undefined
    if (raw === NONE) return 'null'
    const value = Number(raw)
    if (!Number.isInteger(value) || value < min || value > max) fail(`${label} must be a whole number between ${min} and ${max}.`)
    return String(value)
}

const runSql = (sql: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'mekal-player-'))
    const file = join(dir, 'query.sql')
    writeFileSync(file, sql)
    try {
        return execFileSync('supabase', ['db', 'query', '--linked', '-f', file, '-o', 'table'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (cause) {
        const stderr = (cause as { stderr?: string }).stderr ?? String(cause)
        const reason = stderr.match(/ERROR:\s+\w+:\s+([^\n"\\]+)/)?.[1]
        if (/players_profile_details_shape/.test(stderr)) return fail('Those details break a profile rule: check the lengths, height (120–230 cm) and joined year.')
        return fail(reason ?? stderr.split('\n').filter((line) => !/new version|recommend|login role/i.test(line)).join('\n').trim())
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
}

const SHOW_COLUMNS = 'slug, name, position, secondary_positions, state_of_origin, traits, full_name, height_cm, joined_year, favourite_club, favourite_player, quote'

if (values.help || (!positionals.length && !values.list)) {
    console.log(USAGE)
    process.exit(0)
}

if (values.list) {
    console.log(`States: ${MALAYSIAN_STATES.map((state) => state.id).join(', ')}\n`)
    console.log(`Positions: ${POSITIONS.join(', ')}\n`)
    console.log(`Playstyles: ${PLAYSTYLES.map((playstyle) => playstyle.id).join(', ')}`)
    process.exit(0)
}

const slug = positionals[0]!
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(`"${slug}" is not a valid player slug.`)
const where = `where slug = ${literal(slug)}`

if (values.show) {
    console.log(runSql(`select ${SHOW_COLUMNS} from public.players ${where};`))
    process.exit(0)
}

if (values.traits !== undefined && (values['add-traits'] || values['remove-traits'])) fail('Use --traits on its own, or --add-traits / --remove-traits.')

const assignments: string[] = []

if (values.state !== undefined) {
    const state = values.state.trim().toLowerCase()
    assignments.push(`state_of_origin = ${state === NONE ? 'null' : literal(checkAll([state], STATE_IDS, 'state')[0]!)}`)
}

if (values.secondary !== undefined) {
    const codes = values.secondary.trim().toLowerCase() === NONE ? [] : checkAll(list(values.secondary.toUpperCase()), POSITION_CODES, 'position')
    if (codes.length > 4) fail('A player can have at most 4 secondary positions.')
    assignments.push(`secondary_positions = array(select code from unnest(${textArray(codes, 'public.player_position')}) with ordinality as t(code, ord) where code <> position order by ord)`)
}

if (values.traits !== undefined) {
    const ids = values.traits.trim().toLowerCase() === NONE ? [] : checkAll(list(values.traits.toLowerCase()), TRAIT_IDS, 'playstyle')
    assignments.push(`traits = ${textArray(ids, 'text')}`)
}

if (values['add-traits'] || values['remove-traits']) {
    const add = checkAll(list((values['add-traits'] ?? '').toLowerCase()), TRAIT_IDS, 'playstyle')
    const remove = list((values['remove-traits'] ?? '').toLowerCase())
    assignments.push(`traits = array(select id from (select id, min(ord) as first from unnest(traits || ${textArray(add, 'text')}) with ordinality as t(id, ord) where not (id = any (${textArray(remove, 'text')})) group by id) as kept order by first)`)
}

const details: [string, string | undefined][] = [
    ['full_name', optionalText(values['full-name'], 80, 'Full name')],
    ['height_cm', optionalNumber(values.height, 120, 230, 'Height')],
    ['joined_year', optionalNumber(values.joined, 2000, new Date().getFullYear(), 'Joined year')],
    ['favourite_club', optionalText(values.club, 48, 'Favourite club')],
    ['favourite_player', optionalText(values.idol, 48, 'Favourite player')],
    ['quote', optionalText(values.quote, 140, 'Quote')]
]
details.forEach(([column, value]) => value !== undefined && assignments.push(`${column} = ${value}`))

if (!assignments.length) fail('Nothing to update. Run "npm run player" to see the options.')

const update = `update public.players set ${assignments.join(', ')} ${where} returning ${SHOW_COLUMNS};`
const dryRun = Boolean(values['dry-run'])
const output = runSql(dryRun ? `begin;\n${update}\nrollback;` : update)

if (!/\b1 row|\|/.test(output) && !output.includes(slug)) fail(`No player found with slug "${slug}".`)
console.log(output)
console.log(dryRun ? '✓ Dry run only. Nothing was saved.' : `✓ Saved ${slug}.`)
