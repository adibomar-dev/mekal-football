import { randomBytes, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { CURRENT_BUILD_VERSION, getBuildConfig, PHOTO_RULES } from '../src/config/playerBuild.js'
import { validateRegistration, type ValidRegistration } from '../src/utils/playerBuild.js'
import { adminClient, allowInvitation, allowRequest, isSubmissionKey, isTokenShape, json, openInvitation, PHOTO_BUCKET, PRIVATE_PHOTO_PREFIX, sha256 } from './_lib/server.js'

const INVITATION_ERRORS: Record<string, string> = {
    invitation_invalid: 'invalid',
    invitation_revoked: 'revoked',
    invitation_closed: 'closed',
    invitation_used: 'used',
    invitation_full: 'full',
    invitation_expired: 'expired'
}

class PhotoError extends Error {}

const slugFor = (name: string) => {
    const base = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'mekalista'
    return `${base}-${randomBytes(3).toString('hex')}`
}

const processPhoto = async (file: File) => {
    if (file.size > PHOTO_RULES.maxBytes) throw new PhotoError('Photos must be 3 MB or smaller.')
    const buffer = Buffer.from(await file.arrayBuffer())
    if (buffer.length > PHOTO_RULES.maxBytes) throw new PhotoError('Photos must be 3 MB or smaller.')
    let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>
    try {
        metadata = await sharp(buffer, { limitInputPixels: PHOTO_RULES.maxDimension ** 2 }).metadata()
    } catch {
        throw new PhotoError('That file is not a supported image.')
    }
    if (!metadata.format || !(PHOTO_RULES.formats as readonly string[]).includes(metadata.format)) throw new PhotoError('Use a JPEG, PNG or WebP photo.')
    const { width = 0, height = 0 } = metadata
    if (width < PHOTO_RULES.minWidth || height < PHOTO_RULES.minHeight) throw new PhotoError('That photo is too small. Use one at least 300 × 300 pixels.')
    if (width > PHOTO_RULES.maxDimension || height > PHOTO_RULES.maxDimension) throw new PhotoError('That photo is too large. Use one under 6000 pixels on each side.')
    return sharp(buffer).rotate().resize({ height: PHOTO_RULES.outputHeight, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()
}

const playerRecord = (value: ValidRegistration, avatarPath: string | null) => ({
    slug: slugFor(value.displayName),
    name: value.displayName,
    full_name: value.fullName,
    shirt_number: value.shirtNumber,
    position: value.position,
    secondary_positions: value.secondaryPositions,
    preferred_foot: value.preferredFoot,
    state_of_origin: value.stateOfOrigin,
    avatar_path: avatarPath,
    ...value.attributes,
    overall_rating: value.overall,
    rarity: value.rarity,
    traits: value.playstyles,
    build_version: value.buildVersion,
    points_budget: value.pointsBudget,
    attribute_points: value.attributePoints,
    playstyle_points: value.playstylePoints
})

export async function POST(request: Request) {
    let uploadedPath: string | null = null
    const supabase = adminClient()
    try {
        if (!(await allowRequest(request, 'register', 8, 3600))) return json(429, { error: 'Too many submissions from this connection. Try again later.' })
        if (Number(request.headers.get('content-length') ?? 0) > PHOTO_RULES.maxBytes + 512 * 1024) return json(413, { error: 'Photos must be 3 MB or smaller.' })

        const form = await request.formData()
        const token = form.get('token')
        if (!isTokenShape(token)) return json(410, { status: 'invalid' })
        if (!(await allowInvitation(token, 'register-invite', 60, 3600))) return json(429, { error: 'This invitation is busy right now. Try again in a few minutes.' })

        const submissionKey = form.get('submissionKey')
        if (!isSubmissionKey(submissionKey)) return json(400, { error: 'The submission could not be read. Refresh the page and try again.' })

        let payload: unknown
        try {
            payload = JSON.parse(String(form.get('payload') ?? ''))
        } catch {
            return json(400, { error: 'The submission could not be read.' })
        }

        const result = validateRegistration(payload, CURRENT_BUILD_VERSION)
        if ('errors' in result) return json(422, { error: 'Some details need fixing.', details: result.errors })

        const invitation = await openInvitation(token, getBuildConfig().invitationDurationHours)
        // 'used' / 'full' may be this same submission being retried, so the database function decides (idempotency check runs first there).
        const maybeRetry = invitation.status === 'used' || invitation.status === 'full'
        if (invitation.status !== 'valid' && !maybeRetry) return json(410, { status: invitation.status })

        const photo = form.get('photo')
        if (!maybeRetry && photo instanceof File && photo.size > 0) {
            const image = await processPhoto(photo)
            uploadedPath = `${PRIVATE_PHOTO_PREFIX}${randomUUID()}.webp`
            const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(uploadedPath, image, { contentType: 'image/webp', upsert: false })
            if (error) {
                uploadedPath = null
                throw error
            }
        }

        const { data, error } = await supabase.rpc('register_player_submission', { p_token_hash: sha256(token), p_player: playerRecord(result.value, uploadedPath), p_submission_key: submissionKey })
        if (error) {
            const status = Object.entries(INVITATION_ERRORS).find(([code]) => error.message.includes(code))?.[1]
            if (uploadedPath) await supabase.storage.from(PHOTO_BUCKET).remove([uploadedPath])
            uploadedPath = null
            if (status) return json(410, { status })
            throw error
        }

        // A retried request (same submission key) returns the original player; drop the duplicate upload.
        const outcome = (Array.isArray(data) ? data[0] : data) as { player_id: string; created: boolean } | undefined
        if (outcome && !outcome.created && uploadedPath) await supabase.storage.from(PHOTO_BUCKET).remove([uploadedPath]).catch(() => undefined)
        uploadedPath = null

        const { attributes, overall, rarity, playstyles, pointsRemaining, position } = result.value
        return json(outcome?.created === false ? 200 : 201, { ok: true, kind: invitation.kind, player: { overall, rarity, attributes, playstyles, pointsRemaining, position } })
    } catch (cause) {
        if (uploadedPath) await supabase.storage.from(PHOTO_BUCKET).remove([uploadedPath]).catch(() => undefined)
        if (cause instanceof PhotoError) return json(422, { error: cause.message })
        return json(500, { error: 'Your player could not be submitted. Nothing was saved, so you can try again.' })
    }
}
