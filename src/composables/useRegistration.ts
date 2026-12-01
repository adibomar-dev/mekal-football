import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { CURRENT_BUILD_VERSION, getBuildConfig, NAME_LIMITS } from '@/config/playerBuild'
import { MALAYSIAN_STATES } from '@/constants/malaysian-states'
import { ATTRIBUTES, POSITIONS, type Attribute, type Attributes, type Player, type Position, type PreferredFoot } from '@/types/player'
import { computeOverall, positionGroup, suggestedRarity } from '@/utils/playerRating'
import { buildSpend, changeCost, getPlaystyle, isEligible, isValidAttribute, maxAffordableValue, missingRequirements, playerTypeFor, playstyleBlock, playstylesBrokenBy, startingAttributes } from '@/utils/playerBuild'

export type InvitationStatus = 'loading' | 'valid' | 'invalid' | 'expired' | 'revoked' | 'used' | 'closed' | 'full' | 'error'
export type InvitationKind = 'individual' | 'batch'
export type RegistrationStep = 1 | 2 | 3 | 4

interface Draft {
    version: number
    step: RegistrationStep
    fullName: string
    displayName: string
    stateOfOrigin: string
    position: Position | null
    secondaryPositions: Position[]
    preferredFoot: PreferredFoot | null
    shirtNumber: number | null
    attributes: Attributes
    playstyles: string[]
    /** Idempotency key for this player's submission; kept with the draft so retries reuse it. */
    submissionKey: string
}

const DRAFT_PREFIX = 'mekal-register:'
const config = getBuildConfig(CURRENT_BUILD_VERSION)

const newSubmissionKey = () => {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6]! & 0x0f) | 0x40
    bytes[8] = (bytes[8]! & 0x3f) | 0x80
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const isSubmissionKey = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

const emptyDraft = (): Draft => ({
    version: CURRENT_BUILD_VERSION,
    step: 1,
    fullName: '',
    displayName: '',
    stateOfOrigin: '',
    position: null,
    secondaryPositions: [],
    preferredFoot: null,
    shirtNumber: null,
    attributes: startingAttributes(config),
    playstyles: [],
    submissionKey: newSubmissionKey()
})

const hashToken = async (token: string) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

const isPosition = (value: unknown): value is Position => typeof value === 'string' && (POSITIONS as readonly string[]).includes(value)

const sanitizeDraft = (raw: unknown): Draft | null => {
    if (typeof raw !== 'object' || raw === null) return null
    const saved = raw as Partial<Draft>
    const draft = emptyDraft()
    draft.fullName = typeof saved.fullName === 'string' ? saved.fullName.slice(0, NAME_LIMITS.fullName) : ''
    draft.displayName = typeof saved.displayName === 'string' ? saved.displayName.slice(0, NAME_LIMITS.displayName) : ''
    draft.stateOfOrigin = MALAYSIAN_STATES.some((state) => state.id === saved.stateOfOrigin) ? (saved.stateOfOrigin as string) : ''
    draft.position = isPosition(saved.position) ? saved.position : null
    const type = draft.position ? playerTypeFor(draft.position) : null
    draft.secondaryPositions = (Array.isArray(saved.secondaryPositions) ? saved.secondaryPositions : [])
        .filter(isPosition)
        .filter((position, index, list) => list.indexOf(position) === index && position !== draft.position && type === 'outfield' && position !== 'GK')
        .slice(0, config.maximumSecondaryPositions)
    draft.preferredFoot = ['left', 'right', 'both'].includes(saved.preferredFoot as string) ? (saved.preferredFoot as PreferredFoot) : null
    draft.shirtNumber = Number.isInteger(saved.shirtNumber) && (saved.shirtNumber as number) >= 1 && (saved.shirtNumber as number) <= 99 ? (saved.shirtNumber as number) : null
    if (saved.version === CURRENT_BUILD_VERSION && saved.attributes && ATTRIBUTES.every((key) => isValidAttribute(saved.attributes?.[key], config)) && type) {
        draft.attributes = { ...saved.attributes }
        const kept: string[] = []
        ;(Array.isArray(saved.playstyles) ? saved.playstyles : []).forEach((id) => {
            if (typeof id !== 'string' || !draft.position) return
            if (playstyleBlock(id, { position: draft.position, attributes: draft.attributes, playstyles: kept }, config) === null) kept.push(id)
        })
        draft.playstyles = kept
        if (buildSpend(draft, config).remaining < 0) {
            draft.attributes = startingAttributes(config)
            draft.playstyles = []
        }
    }
    if (isSubmissionKey(saved.submissionKey)) draft.submissionKey = saved.submissionKey
    draft.step = [1, 2, 3, 4].includes(saved.step as number) ? (saved.step as RegistrationStep) : 1
    return draft
}

export const useRegistration = (token: string) => {
    const status = ref<InvitationStatus>('loading')
    const expiresAt = ref<string | null>(null)
    const kind = ref<InvitationKind | null>(null)
    const draft = reactive<Draft>(emptyDraft())
    const photo = ref<Blob | null>(null)
    const photoUrl = ref<string | null>(null)
    const submitting = ref(false)
    const submitError = ref<string | null>(null)
    const submitDetails = ref<string[]>([])
    const submitted = ref(false)
    const result = ref<{ overall: number; rarity: Player['rarity'] } | null>(null)
    const restoredDraft = ref(false)
    let storageKey: string | null = null
    // Batch links are shared, so their drafts stay in this tab only and never reach the next person on the same device.
    let store: Storage = localStorage

    const playerType = computed(() => (draft.position ? playerTypeFor(draft.position) : null))
    const spend = computed(() => buildSpend(draft, config))
    const overall = computed(() => (draft.position ? computeOverall(draft.position, draft.attributes) : null))

    const previewPlayer = computed<Player>(() => {
        const position = draft.position ?? 'ST'
        const rating = computeOverall(position, draft.attributes)
        return {
            id: 'draft',
            slug: 'draft',
            name: draft.displayName.trim() || 'Your name',
            nickname: null,
            shirtNumber: draft.shirtNumber,
            position,
            positionGroup: positionGroup(position),
            nationality: 'MY',
            avatarUrl: photoUrl.value,
            attributes: { ...draft.attributes },
            overall: rating,
            rarity: suggestedRarity(rating),
            preferredFoot: draft.preferredFoot ?? 'right',
            playstyle: null,
            traits: draft.playstyles as Player['traits'],
            stateOfOrigin: null,
            profile: { fullName: null, secondaryPositions: draft.secondaryPositions, heightCm: null, joinedYear: null, favouriteClub: null, favouritePlayer: null, quote: null },
            milestones: { apps: 0, goals: 0, assists: 0, motm: 0 },
            status: 'pending'
        }
    })

    const identityComplete = computed(() => draft.fullName.trim().length >= NAME_LIMITS.minimum && draft.displayName.trim().length >= NAME_LIMITS.minimum && Boolean(draft.stateOfOrigin))
    const profileComplete = computed(() => Boolean(draft.position && draft.preferredFoot))

    let persistTimer: ReturnType<typeof setTimeout> | undefined

    const writeDraft = () => {
        if (!storageKey || submitted.value || status.value !== 'valid') return
        try {
            store.setItem(storageKey, JSON.stringify({ ...draft }))
        } catch {
            return
        }
    }

    const persist = () => {
        clearTimeout(persistTimer)
        persistTimer = setTimeout(writeDraft, 300)
    }

    const maxFor = (attribute: Attribute) => (draft.position ? maxAffordableValue({ position: draft.position, attributes: draft.attributes, playstyles: draft.playstyles }, attribute, config) : config.minimumAttribute)

    const load = async () => {
        status.value = 'loading'
        try {
            const response = await fetch(`/api/invitation?token=${encodeURIComponent(token)}`, { headers: { accept: 'application/json' } })
            const body = (await response.json()) as { status?: InvitationStatus; expiresAt?: string | null; kind?: InvitationKind | null }
            if (!response.ok || !body.status) throw new Error('lookup failed')
            expiresAt.value = body.expiresAt ?? null
            kind.value = body.kind ?? null
            storageKey = `${DRAFT_PREFIX}${await hashToken(token)}`
            if (kind.value === 'batch') {
                localStorage.removeItem(storageKey)
                store = sessionStorage
            }
            if (body.status !== 'valid') {
                store.removeItem(storageKey)
                status.value = body.status
                return
            }
            const saved = sanitizeDraft(JSON.parse(store.getItem(storageKey) ?? 'null'))
            if (saved) {
                Object.assign(draft, saved)
                restoredDraft.value = true
            }
            status.value = 'valid'
        } catch {
            status.value = 'error'
        }
    }

    watch(draft, persist, { deep: true })

    const flushDraft = () => {
        clearTimeout(persistTimer)
        writeDraft()
    }

    onMounted(() => window.addEventListener('pagehide', flushDraft))
    onBeforeUnmount(() => {
        window.removeEventListener('pagehide', flushDraft)
        flushDraft()
    })

    const setPhoto = (blob: Blob | null) => {
        if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
        photo.value = blob
        photoUrl.value = blob ? URL.createObjectURL(blob) : null
    }

    const resetBuild = () => {
        draft.attributes = startingAttributes(config)
        draft.playstyles = []
    }

    const buildSpent = computed(() => spend.value.total > 0)

    const setPrimary = (position: Position) => {
        draft.position = position
        draft.secondaryPositions = playerTypeFor(position) === 'goalkeeper' ? [] : draft.secondaryPositions.filter((item) => item !== position && item !== 'GK')
        draft.playstyles = draft.playstyles.filter((id) => {
            const playstyle = getPlaystyle(id)
            return playstyle ? isEligible(playstyle, playerTypeFor(position)) : false
        })
    }

    const toggleSecondary = (position: Position) => {
        if (!draft.position || position === draft.position || playerType.value === 'goalkeeper' || position === 'GK') return
        if (draft.secondaryPositions.includes(position)) draft.secondaryPositions = draft.secondaryPositions.filter((item) => item !== position)
        else if (draft.secondaryPositions.length < config.maximumSecondaryPositions) draft.secondaryPositions = [...draft.secondaryPositions, position]
    }

    const requestAttribute = (attribute: Attribute, value: number) => {
        if (!draft.position) return { applied: false, broken: [] as string[], value }
        const current = draft.attributes[attribute]
        let next = Math.min(config.maximumAttribute, Math.max(config.minimumAttribute, Math.round(value)))
        if (next > current) next = Math.min(next, maxAffordableValue({ position: draft.position, attributes: draft.attributes, playstyles: draft.playstyles }, attribute, config))
        const broken = playstylesBrokenBy(draft.playstyles, { ...draft.attributes, [attribute]: next })
        if (broken.length) return { applied: false, broken, value: next }
        draft.attributes = { ...draft.attributes, [attribute]: next }
        return { applied: true, broken: [], value: next }
    }

    const forceAttribute = (attribute: Attribute, value: number) => {
        const broken = playstylesBrokenBy(draft.playstyles, { ...draft.attributes, [attribute]: value })
        draft.playstyles = draft.playstyles.filter((id) => !broken.includes(id))
        draft.attributes = { ...draft.attributes, [attribute]: value }
    }

    const togglePlaystyle = (id: string) => {
        if (!draft.position) return
        if (draft.playstyles.includes(id)) {
            draft.playstyles = draft.playstyles.filter((item) => item !== id)
            return
        }
        if (playstyleBlock(id, { position: draft.position, attributes: draft.attributes, playstyles: draft.playstyles }, config) === null) draft.playstyles = [...draft.playstyles, id]
    }

    const nextCost = (attribute: Attribute) => (draft.attributes[attribute] >= config.maximumAttribute ? null : changeCost(draft.attributes[attribute], draft.attributes[attribute] + 1, config))

    const blockFor = (id: string) => (draft.position ? playstyleBlock(id, { position: draft.position, attributes: draft.attributes, playstyles: draft.playstyles }, config) : 'type')

    const missingFor = (id: string) => {
        const playstyle = getPlaystyle(id)
        return playstyle ? missingRequirements(playstyle, draft.attributes) : []
    }

    const submit = async () => {
        if (submitting.value) return false
        submitting.value = true
        submitError.value = null
        submitDetails.value = []
        try {
            const form = new FormData()
            form.set('token', token)
            form.set('submissionKey', draft.submissionKey)
            form.set('payload', JSON.stringify({
                fullName: draft.fullName,
                displayName: draft.displayName,
                stateOfOrigin: draft.stateOfOrigin,
                position: draft.position,
                secondaryPositions: draft.secondaryPositions,
                preferredFoot: draft.preferredFoot,
                shirtNumber: draft.shirtNumber,
                attributes: draft.attributes,
                playstyles: draft.playstyles
            }))
            if (photo.value) form.set('photo', photo.value, 'photo.webp')
            const response = await fetch('/api/register', { method: 'POST', body: form })
            const body = (await response.json().catch(() => ({}))) as { status?: InvitationStatus; error?: string; details?: string[]; player?: { overall: number; rarity: Player['rarity'] } }
            if (response.status === 410 && body.status) {
                status.value = body.status
                if (storageKey) store.removeItem(storageKey)
                return false
            }
            if (!response.ok) {
                submitError.value = body.error ?? 'Your player could not be submitted. Try again.'
                submitDetails.value = body.details ?? []
                return false
            }
            result.value = body.player ? { overall: body.player.overall, rarity: body.player.rarity } : null
            submitted.value = true
            if (storageKey) store.removeItem(storageKey)
            return true
        } catch {
            submitError.value = 'No connection. Your build is saved on this device, so try again in a moment.'
            return false
        } finally {
            submitting.value = false
        }
    }

    return {
        config,
        status,
        expiresAt,
        kind,
        draft,
        photo,
        photoUrl,
        playerType,
        spend,
        overall,
        previewPlayer,
        identityComplete,
        profileComplete,
        buildSpent,
        submitting,
        submitError,
        submitDetails,
        submitted,
        result,
        restoredDraft,
        load,
        setPhoto,
        resetBuild,
        setPrimary,
        toggleSecondary,
        requestAttribute,
        maxFor,
        forceAttribute,
        togglePlaystyle,
        nextCost,
        blockFor,
        missingFor,
        submit
    }
}

export type Registration = ReturnType<typeof useRegistration>
