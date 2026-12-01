<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ImagePlus, Pencil, RotateCcw } from 'lucide-vue-next'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import StateSelector from '@/components/player/StateSelector.vue'
import StateFlag from '@/components/player/StateFlag.vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import PhotoEditor from '@/components/register/PhotoEditor.vue'
import PositionPicker from '@/components/register/PositionPicker.vue'
import AttributeControl from '@/components/register/AttributeControl.vue'
import PlaystyleShop from '@/components/register/PlaystyleShop.vue'
import { NAME_LIMITS } from '@/config/playerBuild'
import { useCardShare } from '@/composables/useCardShare'
import { useRegistration, type RegistrationStep } from '@/composables/useRegistration'
import { ATTRIBUTES, POSITION_NAMES, type Attribute, type Player, type Position, type PreferredFoot } from '@/types/player'
import { statLabels, statNames } from '@/utils/playerRating'
import { getPlaystyle, playerTypeFor } from '@/utils/playerBuild'
import { cardWindow } from '@/utils/portraitFrame'
import { strengthTier } from '@/utils/squadAnalysis'
import type { StateId } from '@/constants/malaysian-states'
import crest from '@/assets/mekal-crest.png'
import placeholder from '@/assets/cards/player-placeholder.webp'

const props = defineProps<{ token: string }>()

const STEPS: { id: RegistrationStep; label: string }[] = [
    { id: 1, label: 'Identity' },
    { id: 2, label: 'Position' },
    { id: 3, label: 'Build' },
    { id: 4, label: 'Review' }
]

const FEET: { id: PreferredFoot; label: string }[] = [
    { id: 'left', label: 'Left' },
    { id: 'right', label: 'Right' },
    { id: 'both', label: 'Both' }
]

const router = useRouter()
const reg = useRegistration(props.token)
const share = useCardShare()
const { draft, config } = reg
const now = ref(Date.now())
const previewExpanded = ref(false)
const confirmed = ref(false)
const confirmingReset = ref(false)
const confirmingExit = ref(false)
const attempted = ref(false)
const touched = reactive({ fullName: false, displayName: false, state: false })
const pendingType = ref<Position | null>(null)
const pendingReduction = ref<{ attribute: Attribute; value: number; broken: string[] } | null>(null)
const editor = ref<InstanceType<typeof PhotoEditor> | null>(null)
const successCard = ref<InstanceType<typeof PlayerCard> | null>(null)
let clock: ReturnType<typeof setInterval> | undefined
let resetTimer: ReturnType<typeof setTimeout> | undefined
let leaving = false

const step = computed({ get: () => draft.step, set: (value: RegistrationStep) => (draft.step = value) })
const labels = computed(() => statLabels(draft.position ?? 'ST'))
const names = computed(() => statNames(draft.position ?? 'ST'))
const stateId = computed({ get: () => (draft.stateOfOrigin || null) as StateId | null, set: (value: StateId | null) => (draft.stateOfOrigin = value ?? '') })
const shirt = computed({
    get: () => draft.shirtNumber ?? '',
    set: (value: string | number) => {
        const number = Number(value)
        draft.shirtNumber = value === '' || !Number.isInteger(number) ? null : Math.min(99, Math.max(1, number))
    }
})

const expiry = computed(() => {
    if (!reg.expiresAt.value) return null
    const ms = new Date(reg.expiresAt.value).getTime() - now.value
    if (ms <= 0) return 'Link expired'
    if (ms > 48 * 3_600_000) return `Open until ${new Date(reg.expiresAt.value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    const hours = Math.floor(ms / 3_600_000)
    const minutes = Math.floor((ms % 3_600_000) / 60_000)
    return `Expires in ${hours ? `${hours}h ` : ''}${minutes}m`
})

const isBatch = computed(() => reg.kind.value === 'batch')
const inFlow = computed(() => reg.status.value === 'valid' && !reg.submitted.value)

const reachable = (target: RegistrationStep) => target === 1 || (reg.identityComplete.value && (target === 2 || reg.profileComplete.value))
const canContinue = computed(() => reachable((step.value + 1) as RegistrationStep))
const continueHint = computed(() => {
    if (step.value === 1 && !reg.identityComplete.value) return 'Fill in your names and state first.'
    if (step.value === 2 && !reg.profileComplete.value) return draft.position ? 'Pick your stronger foot first.' : 'Pick your position and stronger foot first.'
    return null
})

// Field errors appear once a field has been left, or after trying to continue.
const nameError = (value: string, wasTouched: boolean) => ((wasTouched || attempted.value) && value.trim().length < NAME_LIMITS.minimum ? `At least ${NAME_LIMITS.minimum} characters.` : null)
const fullNameError = computed(() => nameError(draft.fullName, touched.fullName))
const displayNameError = computed(() => nameError(draft.displayName, touched.displayName))
const stateError = computed(() => ((touched.state || attempted.value) && !draft.stateOfOrigin ? 'Pick your state.' : null))

const spentShare = computed(() => Math.min(1, reg.spend.value.total / config.initialPoints))
const hasProgress = computed(() => Boolean(draft.fullName || draft.displayName || draft.position || reg.buildSpent.value || reg.photo.value))
const finalPlayer = computed<Player>(() => (reg.result.value ? { ...reg.previewPlayer.value, ...reg.result.value } : reg.previewPlayer.value))
const equipped = computed(() => draft.playstyles.map((id) => getPlaystyle(id)).filter((playstyle) => playstyle != null))
const footLabel = computed(() => FEET.find((foot) => foot.id === draft.preferredFoot)?.label ?? '—')

// Shows the same part of the portrait the card shows.
const portraitWindow = cardWindow('full')
const thumbStyle = {
    width: `${100 / portraitWindow.width}%`,
    height: `${100 / portraitWindow.height}%`,
    left: `${(-portraitWindow.x / portraitWindow.width) * 100}%`,
    top: `${(-portraitWindow.y / portraitWindow.height) * 100}%`
}

const affordable = (attribute: Attribute) => {
    const cost = reg.nextCost(attribute)
    return cost !== null && cost <= reg.spend.value.remaining
}

const attributeTier = (value: number) => strengthTier(value)

const stepState = (id: RegistrationStep) => (id === step.value ? 'current' : id < step.value ? 'done' : 'upcoming')

const go = async (next: RegistrationStep) => {
    if (next === step.value || !reachable(next)) return
    step.value = next
    attempted.value = false
    previewExpanded.value = false
    pendingReduction.value = null
    await nextTick()
    window.scrollTo({ top: 0 })
}

const advance = () => {
    if (!canContinue.value) {
        attempted.value = true
        return
    }
    go((step.value + 1) as RegistrationStep)
}

const choosePrimary = (position: Position) => {
    const current = draft.position ? playerTypeFor(draft.position) : null
    if (current && current !== playerTypeFor(position) && reg.buildSpent.value) {
        pendingType.value = position
        return
    }
    reg.setPrimary(position)
}

const confirmTypeSwitch = () => {
    if (!pendingType.value) return
    reg.resetBuild()
    reg.setPrimary(pendingType.value)
    pendingType.value = null
}

const changeAttribute = (attribute: Attribute, value: number) => {
    pendingReduction.value = null
    const result = reg.requestAttribute(attribute, value)
    if (!result.applied && result.broken.length) pendingReduction.value = { attribute, value: result.value, broken: result.broken }
}

const confirmReduction = () => {
    if (!pendingReduction.value) return
    reg.forceAttribute(pendingReduction.value.attribute, pendingReduction.value.value)
    pendingReduction.value = null
}

const brokenNames = computed(() => pendingReduction.value?.broken.map((id) => getPlaystyle(id)?.name ?? id).join(' and ') ?? '')
const brokenRefund = computed(() => pendingReduction.value?.broken.reduce((sum, id) => sum + config.playstylePricing[getPlaystyle(id)?.tier ?? 'standard'], 0) ?? 0)

const jumpToPlaystyles = () => {
    const target = document.getElementById('build-playstyles')
    target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    target?.focus({ preventScroll: true })
}

/** Resets attributes and playstyles only; identity, portrait and position stay. Needs a second tap to confirm. */
const resetBuild = () => {
    if (!confirmingReset.value) {
        confirmingReset.value = true
        clearTimeout(resetTimer)
        resetTimer = setTimeout(() => (confirmingReset.value = false), 4000)
        return
    }
    clearTimeout(resetTimer)
    confirmingReset.value = false
    pendingReduction.value = null
    reg.resetBuild()
}

const exit = () => {
    if (hasProgress.value && !reg.submitted.value && !confirmingExit.value) {
        confirmingExit.value = true
        return
    }
    leaving = true
    router.push('/')
}

const submit = async () => {
    if (!confirmed.value || reg.submitting.value || reg.submitted.value) return
    const ok = await reg.submit()
    if (ok) window.scrollTo({ top: 0 })
}

const downloadCard = () => share.downloadCard(successCard.value?.el ?? null, finalPlayer.value)
const shareCard = () => share.shareCard(successCard.value?.el ?? null, finalPlayer.value, { link: false })

const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (reg.photo.value && !reg.submitted.value && reg.status.value === 'valid') event.preventDefault()
}

watch(() => reg.status.value, (status) => {
    document.title = status === 'valid' ? 'Mekalista Creator · Mekal FC' : 'Mekal FC'
})

watch(() => draft.stateOfOrigin, (value) => {
    if (value) touched.state = true
})

onBeforeRouteUpdate((to) => {
    if (to.params.token !== props.token) window.location.assign(to.fullPath)
})

onBeforeRouteLeave(() => {
    if (leaving || reg.submitted.value || reg.status.value !== 'valid' || !reg.photo.value) return true
    return window.confirm('Leave the creator? Your build is saved on this device, but your photo will need to be added again.')
})

onMounted(() => {
    reg.load()
    clock = setInterval(() => (now.value = Date.now()), 30_000)
    window.addEventListener('beforeunload', onBeforeUnload)
})

onBeforeUnmount(() => {
    clearInterval(clock)
    clearTimeout(resetTimer)
    window.removeEventListener('beforeunload', onBeforeUnload)
})
</script>

<template>
    <div class="cr" :class="{ 'is-flow': inFlow }">
        <header class="cr__bar">
            <div class="cr__brand">
                <img :src="crest" alt="" width="26" height="27" />
                <span>Mekalista Creator</span>
            </div>
            <nav v-if="inFlow" class="cr__steps-wrap" aria-label="Registration steps">
                <ol class="cr__steps">
                    <li v-for="item in STEPS" :key="item.id" :class="`is-${stepState(item.id)}`">
                        <button type="button" :disabled="!reachable(item.id) || item.id === step" :aria-current="item.id === step ? 'step' : undefined" :aria-label="`${item.label}${stepState(item.id) === 'done' ? ', completed' : ''}`" @click="go(item.id)">
                            <span class="cr__step-mark num" aria-hidden="true">
                                <Check v-if="stepState(item.id) === 'done'" :size="14" :stroke-width="3" />
                                <template v-else>{{ item.id }}</template>
                            </span>
                            <span class="cr__step-label">{{ item.label }}</span>
                        </button>
                    </li>
                </ol>
            </nav>
            <div class="cr__bar-end">
                <span v-if="expiry && !reg.submitted.value" class="cr__expiry">{{ expiry }}</span>
                <button class="cr__exit" type="button" @click="exit">Exit</button>
            </div>
            <div v-if="confirmingExit" class="cr__exit-confirm" role="alertdialog" aria-labelledby="exit-title">
                <p id="exit-title">Leave now? Your progress is kept<template v-if="reg.photo.value">, but you'll need to add your photo again</template>.</p>
                <div>
                    <button class="cr__link" type="button" @click="confirmingExit = false">Stay</button>
                    <button class="btn btn--primary btn--sm" type="button" @click="exit">Leave</button>
                </div>
            </div>
        </header>

        <main class="cr__main" :class="{ 'is-wide': inFlow && step === 3 }">
            <div v-if="reg.status.value === 'loading'" class="cr__state" aria-busy="true">
                <span class="cr__skel shimmer" />
                <span class="cr__skel cr__skel--wide shimmer" />
                <span class="sr-only">Checking your invitation…</span>
            </div>

            <div v-else-if="reg.submitted.value" class="cr__done">
                <div class="cr__done-card">
                    <PlayerCard ref="successCard" :player="finalPlayer" variant="full" />
                </div>
                <div class="cr__done-copy">
                    <p class="cr__status-pill"><span aria-hidden="true" />Pending approval</p>
                    <h1 class="cr__title">Welcome to Mekalista.</h1>
                    <p class="cr__lead">{{ finalPlayer.name }} is with the club for approval. Once approved, your card joins the Mekal squad on the site.</p>
                    <div class="cr__done-actions">
                        <button class="btn btn--primary btn--sm" type="button" :disabled="share.state.value === 'working'" @click="downloadCard">Download card</button>
                        <button v-if="share.canNativeShare()" class="btn btn--ghost btn--sm" type="button" :disabled="share.state.value === 'working'" @click="shareCard">Share</button>
                        <RouterLink to="/" class="btn btn--ghost btn--sm">Back to Mekal FC</RouterLink>
                    </div>
                    <p class="cr__muted" aria-live="polite">{{ share.state.value === 'working' ? 'Preparing your card…' : share.message.value && share.state.value !== 'idle' ? share.message.value : '' }}</p>
                </div>
            </div>

            <div v-else-if="reg.status.value !== 'valid'" class="cr__state">
                <template v-if="reg.status.value === 'used'">
                    <h1 class="cr__title">This Mekalista is already in.</h1>
                    <p class="cr__lead">A player has already been submitted with this invitation. If something needs changing, let the club know.</p>
                </template>
                <template v-else-if="reg.status.value === 'full'">
                    <h1 class="cr__title">This invitation is full.</h1>
                    <p class="cr__lead">It has reached its player limit. Ask the club for a new link.</p>
                </template>
                <template v-else-if="reg.status.value === 'closed'">
                    <h1 class="cr__title">Registration is closed.</h1>
                    <p class="cr__lead">The club has closed this invitation. Ask them for a new link if you still need one.</p>
                </template>
                <template v-else-if="reg.status.value === 'expired'">
                    <h1 class="cr__title">This invitation has expired.</h1>
                    <p class="cr__lead">{{ isBatch ? 'Its registration window has ended.' : 'Invitations last 24 hours once opened.' }} Ask the club for a new link.</p>
                </template>
                <template v-else-if="reg.status.value === 'revoked'">
                    <h1 class="cr__title">This invitation is no longer active.</h1>
                    <p class="cr__lead">It has been cancelled. Ask the club for a new link if you still need one.</p>
                </template>
                <template v-else-if="reg.status.value === 'error'">
                    <h1 class="cr__title">We couldn't check your invitation.</h1>
                    <p class="cr__lead">This is usually a connection problem. Try again in a moment.</p>
                    <button class="btn btn--secondary btn--sm" type="button" @click="reg.load()">Try again</button>
                </template>
                <template v-else>
                    <h1 class="cr__title">This invitation link isn't valid.</h1>
                    <p class="cr__lead">Check that you copied the whole link, or ask the club for a new one.</p>
                </template>
                <RouterLink to="/" class="cr__link">Back to Mekal FC</RouterLink>
            </div>

            <div v-else class="cr__workspace" :class="`is-step-${step}`">
                <section class="cr__form">
                    <div class="cr__mini" :class="{ 'is-open': previewExpanded }">
                        <button class="cr__mini-bar" type="button" :aria-expanded="previewExpanded" aria-controls="mini-card" @click="previewExpanded = !previewExpanded">
                            <span class="cr__mini-ovr num">{{ reg.overall.value ?? '—' }}</span>
                            <span class="cr__mini-who">
                                <strong>{{ draft.displayName.trim() || 'Your name' }}</strong>
                                <span>{{ draft.position ?? 'No position' }}<template v-if="step > 1"> · {{ reg.spend.value.remaining }} PP left</template></span>
                            </span>
                            <span class="cr__mini-toggle">
                                {{ previewExpanded ? 'Hide card' : 'Show card' }}
                                <ChevronDown :size="16" aria-hidden="true" />
                            </span>
                        </button>
                        <div v-if="previewExpanded" id="mini-card" class="cr__mini-card">
                            <PlayerCard :player="reg.previewPlayer.value" variant="full" :holo="false" />
                        </div>
                    </div>

                    <template v-if="step === 1">
                        <header class="cr__head">
                            <h1 class="cr__title">Create your identity.</h1>
                            <p class="cr__sub">Every Mekalista has a story. This is where yours starts.</p>
                        </header>

                        <div class="cr__grid">
                            <div class="cr__field" :class="{ 'has-error': fullNameError }">
                                <label for="cr-full-name">Full name</label>
                                <input id="cr-full-name" v-model="draft.fullName" type="text" :maxlength="NAME_LIMITS.fullName" autocomplete="name" placeholder="Muhammad Arif bin Ahmad" :aria-invalid="Boolean(fullNameError)" aria-describedby="cr-full-name-note" required @blur="touched.fullName = true" />
                                <small v-if="fullNameError" id="cr-full-name-note" class="is-error">{{ fullNameError }}</small>
                            </div>
                            <div class="cr__field" :class="{ 'has-error': displayNameError }">
                                <div class="cr__label-row">
                                    <label for="cr-card-name">Card name</label>
                                    <span class="cr__counter num" :class="{ 'is-full': draft.displayName.length >= NAME_LIMITS.displayName }" aria-live="polite">{{ draft.displayName.length }}/{{ NAME_LIMITS.displayName }}</span>
                                </div>
                                <input id="cr-card-name" v-model="draft.displayName" type="text" :maxlength="NAME_LIMITS.displayName" autocomplete="nickname" placeholder="Arif" :aria-invalid="Boolean(displayNameError)" aria-describedby="cr-card-name-note" required @blur="touched.displayName = true" />
                                <small v-if="displayNameError" id="cr-card-name-note" class="is-error">{{ displayNameError }}</small>
                            </div>
                        </div>

                        <div class="cr__field" :class="{ 'has-error': stateError }">
                            <span id="state-label" class="cr__label">State of origin</span>
                            <StateSelector v-model="stateId" aria-labelledby="state-label" />
                            <small v-if="stateError" class="is-error">{{ stateError }}</small>
                        </div>

                        <div class="cr__field">
                            <span class="cr__label">Portrait <em>Optional</em></span>
                            <div class="cr__portrait">
                                <button class="cr__portrait-thumb" type="button" :aria-label="reg.photo.value ? 'Edit portrait' : 'Upload a photo'" @click="reg.photo.value ? editor?.edit() : editor?.choose()">
                                    <img :src="reg.photoUrl.value ?? placeholder" :class="{ 'is-placeholder': !reg.photoUrl.value }" :style="reg.photoUrl.value ? thumbStyle : undefined" alt="" />
                                </button>
                                <div class="cr__portrait-actions">
                                    <button v-if="!reg.photo.value" class="cr__action is-primary" type="button" @click="editor?.choose()">
                                        <ImagePlus :size="18" aria-hidden="true" />
                                        Add your photo
                                    </button>
                                    <template v-else>
                                        <button class="cr__action is-primary" type="button" @click="editor?.edit()">
                                            <Pencil :size="16" aria-hidden="true" />
                                            Edit portrait
                                        </button>
                                        <button class="cr__action" type="button" @click="reg.setPhoto(null)">Use Mekal portrait</button>
                                    </template>
                                </div>
                            </div>
                        </div>
                    </template>

                    <template v-else-if="step === 2">
                        <header class="cr__head">
                            <h1 class="cr__title">Find your position.</h1>
                            <p class="cr__sub">Choose where you make the biggest impact.</p>
                        </header>
                        <PositionPicker :primary="draft.position" :secondary="draft.secondaryPositions" :max-secondary="config.maximumSecondaryPositions" @primary="choosePrimary" @secondary="reg.toggleSecondary" />
                        <div v-if="pendingType" class="cr__confirm" role="alertdialog" aria-labelledby="type-switch">
                            <p id="type-switch">Switching to {{ pendingType === 'GK' ? 'goalkeeper' : 'outfield' }} resets your build and refunds your {{ reg.spend.value.total }} PP.</p>
                            <div>
                                <button class="btn btn--primary btn--sm" type="button" @click="confirmTypeSwitch">Switch</button>
                                <button class="cr__link" type="button" @click="pendingType = null">Keep current</button>
                            </div>
                        </div>
                        <div class="cr__position-details">
                            <div class="cr__field">
                                <span id="foot-label" class="cr__label">Stronger foot</span>
                                <div class="cr__feet" role="radiogroup" aria-labelledby="foot-label">
                                    <button v-for="foot in FEET" :key="foot.id" type="button" role="radio" class="cr__foot" :aria-checked="draft.preferredFoot === foot.id" @click="draft.preferredFoot = foot.id">
                                        <Check v-if="draft.preferredFoot === foot.id" :size="16" :stroke-width="3" aria-hidden="true" />
                                        {{ foot.label }}
                                    </button>
                                </div>
                                <small v-if="attempted && !draft.preferredFoot" class="is-error">Pick your stronger foot.</small>
                            </div>
                            <div class="cr__field">
                                <label for="cr-shirt" class="cr__label">Shirt number <em>Optional</em></label>
                                <input id="cr-shirt" v-model="shirt" class="cr__shirt" type="number" inputmode="numeric" min="1" max="99" placeholder="10" />
                            </div>
                        </div>
                    </template>

                    <template v-else-if="step === 3">
                        <header class="cr__head">
                            <h1 class="cr__title">Build your playstyle.</h1>
                            <p class="cr__sub">Make every point count.</p>
                        </header>

                        <div class="cr__points" role="group" aria-label="Player points">
                            <p class="cr__points-left">
                                <strong class="num">{{ reg.spend.value.remaining }}</strong>
                                <span>PP left <small>of <span class="num">{{ config.initialPoints }}</span></small></span>
                            </p>
                            <dl class="cr__points-stats">
                                <div><dt>Allocated</dt><dd class="num">{{ reg.spend.value.total }} PP</dd></div>
                                <div>
                                    <dt>Playstyles</dt>
                                    <dd><button class="cr__points-jump num" type="button" @click="jumpToPlaystyles">{{ draft.playstyles.length }}/{{ config.maximumPlaystyles }}</button></dd>
                                </div>
                                <div class="cr__points-ovr"><dt>OVR</dt><dd class="num">{{ reg.overall.value }}</dd></div>
                            </dl>
                            <button class="cr__reset" :class="{ 'is-confirming': confirmingReset }" type="button" :title="confirmingReset ? undefined : 'Reset attributes and playstyles'" @click="resetBuild">
                                <RotateCcw :size="15" aria-hidden="true" />
                                <span>{{ confirmingReset ? 'Tap again to reset' : 'Reset build' }}</span>
                            </button>
                            <span class="cr__points-bar" role="progressbar" :aria-valuenow="reg.spend.value.total" aria-valuemin="0" :aria-valuemax="config.initialPoints" aria-label="Player points allocated"><span :style="{ transform: `scaleX(${spentShare})` }" /></span>
                            <p class="sr-only" aria-live="polite">{{ reg.spend.value.remaining }} PP left</p>
                        </div>

                        <div class="cr__build">
                            <section class="cr__build-col" aria-labelledby="build-attributes">
                                <h2 id="build-attributes" class="cr__section">Attributes <span class="num">{{ reg.spend.value.attributes }} PP</span></h2>
                                <div class="cr__attrs">
                                    <template v-for="key in ATTRIBUTES" :key="key">
                                        <AttributeControl
                                            :code="labels[key]"
                                            :name="names[key]"
                                            :value="draft.attributes[key]"
                                            :min="config.minimumAttribute"
                                            :max="config.maximumAttribute"
                                            :limit="reg.maxFor(key)"
                                            :next-cost="reg.nextCost(key)"
                                            :affordable="affordable(key)"
                                            @change="changeAttribute(key, $event)"
                                        />
                                        <div v-if="pendingReduction?.attribute === key" class="cr__confirm" role="alertdialog" :aria-labelledby="`reduce-${key}`">
                                            <p :id="`reduce-${key}`">Dropping {{ labels[key] }} to {{ pendingReduction.value }} unequips {{ brokenNames }} (+{{ brokenRefund }} PP).</p>
                                            <div>
                                                <button class="btn btn--primary btn--sm" type="button" @click="confirmReduction">Drop it</button>
                                                <button class="cr__link" type="button" @click="pendingReduction = null">Keep it</button>
                                            </div>
                                        </div>
                                    </template>
                                </div>
                            </section>

                            <section id="build-playstyles" class="cr__build-col cr__anchor" tabindex="-1" aria-labelledby="build-playstyles-title">
                                <h2 id="build-playstyles-title" class="cr__section">Playstyles <span class="num">{{ reg.spend.value.playstyles }} PP</span></h2>
                                <PlaystyleShop :registration="reg" />
                            </section>
                        </div>
                    </template>

                    <template v-else>
                        <header class="cr__head">
                            <h1 class="cr__title">Ready to represent.</h1>
                            <p class="cr__sub">One final look before you become a Mekalista.</p>
                        </header>

                        <div class="cr__review-card">
                            <PlayerCard :player="reg.previewPlayer.value" variant="full" />
                        </div>

                        <div class="cr__hero">
                            <span class="cr__hero-ovr num" :aria-label="`Overall ${reg.overall.value}`">{{ reg.overall.value }}</span>
                            <div class="cr__hero-who">
                                <p class="cr__hero-name">{{ draft.displayName }}</p>
                                <p class="cr__hero-full">{{ draft.fullName }}</p>
                            </div>
                        </div>

                        <section class="cr__sum" aria-labelledby="sum-identity">
                            <header>
                                <h2 id="sum-identity">Identity</h2>
                                <button class="cr__edit" type="button" aria-label="Edit identity" @click="go(1)">
                                    <Pencil :size="14" aria-hidden="true" />Edit
                                </button>
                            </header>
                            <div class="cr__sum-row">
                                <StateFlag :id="draft.stateOfOrigin" :height="14" show-name />
                            </div>
                        </section>

                        <section class="cr__sum" aria-labelledby="sum-position">
                            <header>
                                <h2 id="sum-position">Position</h2>
                                <button class="cr__edit" type="button" aria-label="Edit position" @click="go(2)">
                                    <Pencil :size="14" aria-hidden="true" />Edit
                                </button>
                            </header>
                            <div class="cr__sum-row">
                                <ul class="cr__chips">
                                    <li v-if="draft.position" class="cr__chip is-primary" :title="POSITION_NAMES[draft.position]">{{ draft.position }}</li>
                                    <li v-for="position in draft.secondaryPositions" :key="position" class="cr__chip" :title="POSITION_NAMES[position]">{{ position }}</li>
                                </ul>
                                <span class="cr__muted">{{ footLabel }} foot<template v-if="draft.shirtNumber"> · No. <span class="num">{{ draft.shirtNumber }}</span></template></span>
                            </div>
                        </section>

                        <section class="cr__sum" aria-labelledby="sum-build">
                            <header>
                                <h2 id="sum-build">Build</h2>
                                <button class="cr__edit" type="button" aria-label="Edit build" @click="go(3)">
                                    <Pencil :size="14" aria-hidden="true" />Edit
                                </button>
                            </header>
                            <dl class="cr__sum-attrs">
                                <div v-for="key in ATTRIBUTES" :key="key" :class="`is-${attributeTier(draft.attributes[key])}`">
                                    <dt :title="names[key]">{{ labels[key] }}</dt>
                                    <dd class="num">{{ draft.attributes[key] }}</dd>
                                    <span class="cr__sum-bar" aria-hidden="true"><span :style="{ transform: `scaleX(${draft.attributes[key] / config.maximumAttribute})` }" /></span>
                                </div>
                            </dl>
                            <ul v-if="equipped.length" class="cr__sum-styles">
                                <li v-for="playstyle in equipped" :key="playstyle.id"><PlaystyleIcon :id="playstyle.id" :size="28" :tooltip="false" />{{ playstyle.name }}</li>
                            </ul>
                            <p v-else class="cr__muted">No playstyles.</p>
                            <dl class="cr__sum-points">
                                <div><dt>Allocated</dt><dd class="num">{{ reg.spend.value.total }} PP</dd></div>
                                <div><dt>Remaining</dt><dd class="num">{{ reg.spend.value.remaining }} PP</dd></div>
                                <div><dt>Playstyles</dt><dd class="num">{{ draft.playstyles.length }}/{{ config.maximumPlaystyles }}</dd></div>
                            </dl>
                            <p v-if="reg.spend.value.remaining > 0" class="cr__note">{{ reg.spend.value.remaining }} PP still unspent.</p>
                        </section>

                        <div class="cr__finish">
                            <label class="cr__check">
                                <input v-model="confirmed" type="checkbox" />
                                <span>Everything's correct. Once I submit, my player is locked in.</span>
                            </label>
                            <div v-if="reg.submitError.value" class="cr__error" role="alert">
                                <p>{{ reg.submitError.value }}</p>
                                <ul v-if="reg.submitDetails.value.length"><li v-for="detail in reg.submitDetails.value" :key="detail">{{ detail }}</li></ul>
                            </div>
                            <p class="cr__muted">The club approves every Mekalista before they join the squad on the site.</p>
                        </div>
                    </template>

                    <div class="cr__nav">
                        <button v-if="step > 1" class="btn btn--ghost btn--sm cr__back" type="button" @click="go((step - 1) as RegistrationStep)">
                            <ChevronLeft :size="16" :stroke-width="2.5" aria-hidden="true" />
                            Back
                        </button>
                        <p v-if="attempted && continueHint" class="cr__nav-hint" role="status">{{ continueHint }}</p>
                        <button v-if="step < 4" class="btn btn--primary btn--sm cr__next" :class="{ 'is-blocked': !canContinue }" type="button" :aria-disabled="!canContinue" @click="advance">
                            Continue
                            <ChevronRight :size="16" :stroke-width="2.5" aria-hidden="true" />
                        </button>
                        <button v-else class="btn btn--primary btn--sm cr__next" type="button" :disabled="!confirmed || reg.submitting.value" :aria-busy="reg.submitting.value" @click="submit">{{ reg.submitting.value ? 'Submitting…' : reg.submitError.value ? 'Try again' : 'Become a Mekalista' }}</button>
                    </div>
                </section>

                <PhotoEditor ref="editor" :player="reg.previewPlayer.value" @confirm="reg.setPhoto" />

                <aside class="cr__preview" aria-label="Card preview">
                    <PlayerCard :player="reg.previewPlayer.value" variant="full" />
                    <ul v-if="step >= 3 && equipped.length" class="cr__preview-styles" aria-label="Equipped playstyles">
                        <li v-for="playstyle in equipped" :key="playstyle.id"><PlaystyleIcon :id="playstyle.id" :size="28" /></li>
                    </ul>
                    <p v-if="step === 3" class="cr__preview-meta"><span class="num">{{ reg.spend.value.remaining }}</span> PP left · <span class="num">{{ draft.playstyles.length }}</span>/{{ config.maximumPlaystyles }} playstyles</p>
                </aside>
            </div>
        </main>
    </div>
</template>

<style scoped>
.cr {
    --cr-bar: 60px;
    --cr-max: 1120px;
    --cr-wide: 1400px;

    min-height: 100svh;
    background: var(--c-canvas);
}

/* Header */

.cr__bar {
    position: sticky;
    top: 0;
    z-index: 40;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-4);
    min-height: var(--cr-bar);
    padding: 0 max(var(--space-4), calc((100% - var(--cr-wide)) / 2));
    border-bottom: 1px solid var(--c-line);
    background: rgb(9 11 14 / 0.94);
    backdrop-filter: blur(8px);
}

.cr__brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    font-size: var(--fs-small);
    font-weight: 750;
}

.cr__brand span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.cr__steps {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    list-style: none;
}

.cr__steps li {
    display: flex;
    align-items: center;
    gap: var(--space-1);
}

.cr__steps li + li::before {
    content: '';
    width: 20px;
    height: 2px;
    border-radius: 1px;
    background: var(--c-line-strong);
}

.cr__steps li.is-done + li::before,
.cr__steps li.is-current::before {
    background: var(--c-accent);
}

.cr__steps button {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 40px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.cr__steps button:hover:not(:disabled) {
    color: var(--c-text);
}

.cr__steps button:disabled {
    cursor: default;
}

.cr__steps .is-current button {
    color: var(--c-text);
    font-weight: 750;
}

.cr__steps .is-upcoming button:disabled {
    color: var(--c-text-faint);
}

.cr__step-mark {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex: none;
    border: 1.5px solid currentColor;
    border-radius: 50%;
    font-size: 0.75rem;
    font-weight: 800;
}

.cr__steps .is-current .cr__step-mark {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.cr__steps .is-done .cr__step-mark {
    border-color: var(--c-accent);
    color: var(--c-accent);
}

.cr__bar-end {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-4);
}

.cr__expiry {
    font-size: 0.75rem;
    color: var(--c-text-muted);
    white-space: nowrap;
}

.cr__exit {
    min-height: 36px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.cr__exit:hover {
    border-color: var(--c-text-muted);
}

.cr__exit-confirm {
    position: absolute;
    top: calc(100% + 8px);
    right: max(var(--space-4), calc((100% - var(--cr-wide)) / 2));
    display: grid;
    gap: var(--space-3);
    width: min(340px, calc(100% - 32px));
    padding: var(--space-4);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-md);
    background: var(--c-surface-raised);
    font-size: var(--fs-small);
}

.cr__exit-confirm div {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-4);
}

/* Shared */

.cr__main {
    width: min(var(--cr-max), 100% - 32px);
    margin: 0 auto;
    padding: var(--space-6) 0 var(--space-7);
}

.cr__main.is-wide {
    width: min(var(--cr-wide), 100% - 32px);
}

.cr__state {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    max-width: 560px;
    padding-block: var(--space-7);
}

.cr__skel {
    display: block;
    width: 40%;
    height: 16px;
    border-radius: 4px;
    background: var(--c-surface);
}

.cr__skel--wide {
    width: 80%;
    height: 40px;
}

.cr__title {
    font-size: clamp(1.625rem, 1.3rem + 1.1vw, 2.125rem);
    font-stretch: 75%;
    font-weight: 850;
    line-height: 1.05;
}

.cr__lead {
    font-size: var(--fs-body);
    line-height: 1.5;
    color: var(--c-text-muted);
}

.cr__sub {
    font-size: var(--fs-body);
    color: var(--c-text-muted);
}

.cr__muted {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.cr__link {
    min-height: 36px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-accent);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.cr__link:hover {
    text-decoration: underline;
}

.cr__link:focus-visible,
.cr__exit:focus-visible,
.cr__steps button:focus-visible,
.cr__foot:focus-visible,
.cr__action:focus-visible,
.cr__portrait-thumb:focus-visible,
.cr__reset:focus-visible,
.cr__points-jump:focus-visible,
.cr__edit:focus-visible,
.cr__mini-bar:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

/* Workspace: form on the left, live card on the right */

.cr__workspace {
    display: grid;
    grid-template-columns: minmax(0, 640px) 320px;
    justify-content: center;
    gap: var(--space-7);
    align-items: start;
}

.cr__workspace.is-step-3 {
    grid-template-columns: minmax(0, 1fr) 280px;
    gap: var(--space-6);
}

.cr__form {
    display: grid;
    align-content: start;
    gap: var(--space-5);
    min-width: 0;
}

.cr__head {
    display: grid;
    gap: var(--space-2);
}

.cr__preview {
    position: sticky;
    top: calc(var(--cr-bar) + var(--space-5));
    display: grid;
    justify-items: center;
    gap: var(--space-3);
}

.cr__preview :deep(.card) {
    --w: min(300px, calc((100svh - var(--cr-bar) - 140px) * 0.66));
}

.is-step-3 .cr__preview :deep(.card) {
    --w: min(270px, calc((100svh - var(--cr-bar) - 180px) * 0.66));
}

.is-step-4 .cr__preview :deep(.card) {
    --w: min(320px, calc((100svh - var(--cr-bar) - 120px) * 0.66));
}

.cr__preview-styles {
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    list-style: none;
}

.cr__preview-meta {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.cr__preview-meta .num {
    font-weight: 800;
    color: var(--c-text);
}

.cr__mini {
    display: none;
}

/* Fields */

.cr__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
}

.cr__field {
    display: grid;
    align-content: start;
    gap: 6px;
    min-width: 0;
}

.cr__field > label,
.cr__label,
.cr__label-row label {
    font-size: var(--fs-small);
    font-weight: 700;
    color: var(--c-text);
}

.cr__label-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
}

.cr__counter {
    font-size: 0.75rem;
    font-weight: 650;
    color: var(--c-text-muted);
}

.cr__counter.is-full {
    color: var(--c-accent);
}

.cr__field em {
    margin-left: 6px;
    font-size: 0.75rem;
    font-style: normal;
    font-weight: 600;
    color: var(--c-text-muted);
}

.cr__field input {
    width: 100%;
    min-height: 46px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-sm);
    background: var(--c-surface-sunken);
    color: var(--c-text);
    font: inherit;
    font-size: 1rem;
    font-weight: 600;
}

.cr__field input::placeholder {
    font-weight: 400;
    color: var(--c-text-faint);
}

.cr__field input:-webkit-autofill,
.cr__field input:-webkit-autofill:hover,
.cr__field input:-webkit-autofill:focus {
    -webkit-text-fill-color: var(--c-text);
    caret-color: var(--c-text);
    box-shadow: 0 0 0 100px var(--c-surface-sunken) inset;
    transition: background-color 9999s;
}

.cr__field input:hover {
    border-color: var(--c-text-faint);
}

.cr__field input:focus {
    outline: none;
    border-color: var(--c-accent);
    box-shadow: 0 0 0 3px var(--c-accent-soft);
}

.cr__field.has-error input {
    border-color: var(--c-danger);
}

.cr__field small {
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.cr__field small.is-error {
    color: var(--c-danger);
    font-weight: 600;
}

/* Portrait */

.cr__portrait {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-4);
}

.cr__portrait-thumb {
    position: relative;
    width: 76px;
    aspect-ratio: 627 / 648;
    overflow: hidden;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--c-surface-raised);
    cursor: pointer;
}

.cr__portrait-thumb img {
    position: absolute;
    max-width: none;
}

.cr__portrait-thumb img.is-placeholder {
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 0;
}

.cr__portrait-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
}

.cr__action {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 40px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.cr__action:hover {
    color: var(--c-text);
}

.cr__action.is-primary {
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    color: var(--c-accent);
}

.cr__action.is-primary:hover {
    background: rgb(245 163 11 / 0.24);
}

/* Position */

.cr__position-details {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 140px;
    align-items: start;
    gap: var(--space-5);
}

.cr__feet {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
}

.cr__foot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 4px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 700;
    cursor: pointer;
}

.cr__foot:hover {
    color: var(--c-text);
}

.cr__foot[aria-checked='true'] {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.cr__confirm {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--c-surface-raised);
    font-size: var(--fs-small);
}

.cr__confirm div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4);
}

/* Build */

.cr__points {
    position: sticky;
    top: var(--cr-bar);
    z-index: 5;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-5);
    margin-inline: calc(var(--space-4) * -1);
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--c-line);
    background: rgb(9 11 14 / 0.96);
    backdrop-filter: blur(8px);
}

.cr__points-left {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    font-size: var(--fs-small);
    font-weight: 650;
    color: var(--c-text-muted);
}

.cr__points-left strong {
    font-size: 2.25rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    color: var(--c-accent);
}

.cr__points-left span {
    display: grid;
    line-height: 1.2;
}

.cr__points-left small {
    font-size: 0.75rem;
    font-weight: 500;
}

.cr__points-stats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-5);
    margin: 0;
}

.cr__points-stats div {
    display: grid;
}

.cr__points-stats dt {
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.cr__points-stats dd {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 800;
}

.cr__points-jump {
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text);
    font: inherit;
    text-decoration: underline dotted var(--c-text-muted);
    text-underline-offset: 3px;
    cursor: pointer;
}

.cr__points-jump:hover {
    color: var(--c-accent);
}

.cr__reset {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 650;
    white-space: nowrap;
    cursor: pointer;
}

.cr__reset:hover {
    color: var(--c-text);
}

.cr__reset.is-confirming {
    border-color: var(--c-danger);
    color: var(--c-danger);
}

.cr__points-bar {
    grid-column: 1 / -1;
    height: 4px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--c-line-strong);
}

.cr__points-bar span {
    display: block;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left;
}

.cr__build {
    display: grid;
    gap: var(--space-6);
}

.cr__build-col {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    min-width: 0;
}

.cr__anchor {
    scroll-margin-top: calc(var(--cr-bar) + 110px);
}

.cr__anchor:focus {
    outline: none;
}

.cr__section {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    font-size: 1.0625rem;
    font-weight: 800;
}

.cr__section .num {
    font-size: 0.8125rem;
    font-weight: 650;
    color: var(--c-text-muted);
}

.cr__attrs {
    display: grid;
}

.cr__attrs .cr__confirm {
    margin-block: var(--space-2);
}

/* Review */

.cr__review-card {
    display: none;
}

.cr__hero {
    display: flex;
    align-items: center;
    gap: var(--space-4);
}

.cr__hero-ovr {
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    flex: none;
    border: 2px solid var(--c-accent);
    border-radius: 50%;
    background: var(--c-accent-soft);
    font-size: 1.75rem;
    font-stretch: 62%;
    font-weight: 900;
    color: var(--c-accent);
}

.cr__hero-who {
    display: grid;
    min-width: 0;
}

.cr__hero-name {
    overflow: hidden;
    font-size: 1.5rem;
    font-stretch: 75%;
    font-weight: 850;
    line-height: 1.1;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.cr__hero-full {
    overflow: hidden;
    font-size: var(--fs-small);
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--c-text-muted);
}

.cr__sum {
    display: grid;
    gap: var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--c-line);
}

.cr__sum header {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.cr__sum h2 {
    font-size: var(--fs-small);
    font-weight: 750;
    color: var(--c-text-muted);
}

.cr__edit {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-accent);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 700;
    cursor: pointer;
}

.cr__edit:hover {
    background: var(--c-accent-soft);
}

.cr__sum-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    font-size: var(--fs-small);
}

.cr__chips {
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    list-style: none;
}

.cr__chip {
    min-width: 40px;
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    font-size: 0.75rem;
    font-weight: 800;
    text-align: center;
    color: var(--c-accent);
}

.cr__chip.is-primary {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.cr__sum-attrs {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-3);
    margin: 0;
}

.cr__sum-attrs div {
    --tone: var(--c-text);

    display: grid;
    gap: 2px;
}

.cr__sum-attrs .is-elite { --tone: var(--fit-good); }
.cr__sum-attrs .is-strong { --tone: var(--fit-close); }
.cr__sum-attrs .is-weak { --tone: var(--c-text-muted); }

.cr__sum-attrs dt {
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: var(--c-text-muted);
}

.cr__sum-attrs dd {
    margin: 0;
    font-size: 1.5rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    color: var(--tone);
}

.cr__sum-bar {
    display: block;
    height: 3px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--c-line-strong);
}

.cr__sum-bar span {
    display: block;
    height: 100%;
    background: var(--tone);
    transform-origin: left;
}

.cr__sum-styles {
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: var(--space-2) var(--space-4);
    list-style: none;
    font-size: var(--fs-small);
    font-weight: 650;
}

.cr__sum-styles li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
}

.cr__sum-points {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-6);
    margin: 0;
}

.cr__sum-points div {
    display: grid;
}

.cr__sum-points dt {
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.cr__sum-points dd {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 800;
}

.cr__note {
    font-size: var(--fs-small);
    font-weight: 650;
    color: var(--c-accent);
}

.cr__finish {
    display: grid;
    gap: var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--c-line);
}

.cr__check {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--space-3);
    font-size: var(--fs-small);
    cursor: pointer;
}

.cr__check input {
    width: 20px;
    height: 20px;
    margin-top: 1px;
    accent-color: var(--c-accent);
}

.cr__error {
    font-size: var(--fs-small);
    color: var(--c-danger);
}

.cr__error ul {
    padding-left: var(--space-4);
}

/* Navigation sits right under the step content; on the long Build step it stays pinned. */

.cr__nav {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-4) 0 calc(var(--space-4) + env(safe-area-inset-bottom));
    border-top: 1px solid var(--c-line);
    background: var(--c-canvas);
}

.is-step-3 .cr__nav {
    position: sticky;
    bottom: 0;
    z-index: 20;
}

.cr__back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}

.cr__nav-hint {
    flex: 1;
    font-size: var(--fs-small);
    color: var(--c-text);
    text-align: right;
}

.cr__next {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 140px;
    justify-content: center;
    margin-left: auto;
}

.cr__next.is-blocked {
    opacity: 0.55;
}

/* Completion */

.cr__done {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-7);
    max-width: 880px;
    margin: 0 auto;
    padding-block: var(--space-6);
}

.cr__done-card {
    animation: cr-reveal 700ms var(--ease-out) both;
}

.cr__done-card :deep(.card) {
    --w: min(320px, 80vw);
}

.cr__done-copy {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    animation: cr-rise 500ms 250ms var(--ease-out) both;
}

.cr__done-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-2);
}

.cr__status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    background: var(--c-accent-soft);
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-accent);
}

.cr__status-pill span {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
}

@keyframes cr-reveal {
    from {
        opacity: 0;
        transform: translateY(16px) scale(0.96);
    }
}

@keyframes cr-rise {
    from {
        opacity: 0;
        transform: translateY(12px);
    }
}

/* Responsive */

@media (min-width: 1200px) {
    .cr__build {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
        align-items: start;
    }
}

@media (max-width: 1080px) {
    .cr__bar {
        grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .cr__steps-wrap {
        justify-self: center;
    }

    .cr__step-label {
        display: none;
    }

    .cr__steps .is-current .cr__step-label {
        display: inline;
    }

    .cr__workspace {
        grid-template-columns: minmax(0, 1fr) 280px;
        gap: var(--space-6);
    }
}

@media (max-width: 900px) {
    .cr {
        --cr-bar: 56px;
    }

    .cr__expiry {
        display: none;
    }

    .cr__main {
        padding: var(--space-4) 0 calc(76px + var(--space-6));
    }

    .cr__workspace,
    .cr__workspace.is-step-3 {
        grid-template-columns: minmax(0, 1fr);
    }

    .cr__preview {
        display: none;
    }

    .cr__mini {
        display: grid;
        border: 1px solid var(--c-line);
        border-radius: var(--radius-md);
        background: var(--c-surface-sunken);
    }

    .cr__mini-bar {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: 52px;
        padding: var(--space-2) var(--space-3);
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
    }

    .cr__mini-ovr {
        font-size: 1.625rem;
        font-stretch: 62%;
        font-weight: 900;
        color: var(--c-accent);
    }

    .cr__mini-who {
        display: grid;
        min-width: 0;
        font-size: 0.75rem;
        color: var(--c-text-muted);
    }

    .cr__mini-who strong {
        overflow: hidden;
        font-size: var(--fs-small);
        white-space: nowrap;
        text-overflow: ellipsis;
        color: var(--c-text);
    }

    .cr__mini-toggle {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 0.75rem;
        font-weight: 700;
        color: var(--c-accent);
    }

    .cr__mini-toggle svg {
        transition: transform var(--dur-fast);
    }

    .cr__mini.is-open .cr__mini-toggle svg {
        transform: rotate(180deg);
    }

    .cr__mini-card {
        display: grid;
        justify-items: center;
        padding: 0 var(--space-3) var(--space-4);
    }

    .cr__mini-card :deep(.card) {
        --w: min(220px, 62vw);
    }

    .is-step-4 .cr__mini {
        display: none;
    }

    .cr__review-card {
        display: grid;
        justify-items: center;
    }

    .cr__review-card :deep(.card) {
        --w: min(250px, 68vw);
    }

    .cr__nav,
    .is-step-3 .cr__nav {
        position: fixed;
        inset: auto 0 0;
        z-index: 30;
        padding: var(--space-3) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom));
        background: rgb(9 11 14 / 0.96);
        backdrop-filter: blur(8px);
    }

    .cr__nav-hint {
        position: absolute;
        bottom: 100%;
        left: 0;
        right: 0;
        padding: var(--space-2) var(--space-4);
        border-top: 1px solid var(--c-line);
        background: var(--c-surface-raised);
        text-align: left;
    }

    .cr__done {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        gap: var(--space-5);
        text-align: center;
    }

    .cr__done-copy,
    .cr__done-actions {
        justify-items: center;
        justify-content: center;
    }
}

@media (max-width: 760px) {
    .cr__position-details {
        grid-template-columns: minmax(0, 1fr) 96px;
        gap: var(--space-3);
    }

    .cr__points {
        grid-template-columns: auto minmax(0, 1fr);
        gap: var(--space-2) var(--space-4);
    }

    .cr__points-stats {
        justify-content: flex-end;
        gap: var(--space-1) var(--space-4);
    }

    .cr__points-ovr {
        display: none !important;
    }

    .cr__reset {
        grid-column: 1 / -1;
        justify-self: start;
        min-height: 32px;
        order: 3;
    }

    .cr__points-bar {
        order: 2;
    }
}

@media (max-width: 640px) {
    .cr__brand span {
        display: none;
    }

    .cr__steps li + li::before {
        width: 10px;
    }

    .cr__steps button {
        padding: 0 4px;
    }

    .cr__grid {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-4);
    }

    .cr__sum-attrs {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .cr__portrait {
        gap: var(--space-3);
    }

    .cr__portrait-thumb {
        width: 64px;
    }
}

@media (max-width: 400px) {
    .cr__steps .is-current .cr__step-label {
        display: none;
    }
}

@media (prefers-reduced-motion: reduce) {
    .cr__done-card,
    .cr__done-copy {
        animation: none;
    }

    .cr__mini-toggle svg {
        transition: none;
    }
}
</style>
