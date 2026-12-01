<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import StateSelector from '@/components/player/StateSelector.vue'
import StateFlag from '@/components/player/StateFlag.vue'
import PlaystyleIcon from '@/components/player/PlaystyleIcon.vue'
import PhotoEditor from '@/components/register/PhotoEditor.vue'
import PositionPicker from '@/components/register/PositionPicker.vue'
import AttributeControl from '@/components/register/AttributeControl.vue'
import PlaystyleShop from '@/components/register/PlaystyleShop.vue'
import { useCardShare } from '@/composables/useCardShare'
import { useRegistration, type RegistrationStep } from '@/composables/useRegistration'
import { ATTRIBUTES, POSITION_NAMES, type Attribute, type Player, type Position } from '@/types/player'
import { statLabels, statNames } from '@/utils/playerRating'
import { getPlaystyle, playerTypeFor } from '@/utils/playerBuild'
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

const router = useRouter()
const reg = useRegistration(props.token)
const share = useCardShare()
const { draft, config } = reg
const now = ref(Date.now())
const previewExpanded = ref(false)
const confirmed = ref(false)
const confirmingReset = ref(false)
const confirmingExit = ref(false)
const buildTab = ref<'attributes' | 'playstyles'>('attributes')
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
    const hours = Math.floor(ms / 3_600_000)
    const minutes = Math.floor((ms % 3_600_000) / 60_000)
    return `Expires in ${hours ? `${hours}h ` : ''}${minutes}m`
})

const reachable = (target: RegistrationStep) => target === 1 || (reg.identityComplete.value && (target === 2 || reg.profileComplete.value))
const canContinue = computed(() => reachable((step.value + 1) as RegistrationStep))
const continueHint = computed(() => {
    if (step.value === 1 && !reg.identityComplete.value) return 'Add your names and state to continue.'
    if (step.value === 2 && !reg.profileComplete.value) return 'Choose a primary position and preferred foot.'
    return null
})

const spentShare = computed(() => reg.spend.value.total / config.initialPoints)
const hasProgress = computed(() => Boolean(draft.fullName || draft.displayName || draft.position || reg.buildSpent.value || reg.photo.value))
const finalPlayer = computed<Player>(() => (reg.result.value ? { ...reg.previewPlayer.value, ...reg.result.value } : reg.previewPlayer.value))
const equipped = computed(() => draft.playstyles.map((id) => getPlaystyle(id)).filter((playstyle) => playstyle != null))

const affordable = (attribute: Attribute) => {
    const cost = reg.nextCost(attribute)
    return cost !== null && cost <= reg.spend.value.remaining
}

const go = async (next: RegistrationStep) => {
    if (next === step.value || !reachable(next)) return
    step.value = next
    previewExpanded.value = false
    pendingReduction.value = null
    await nextTick()
    window.scrollTo({ top: 0 })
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

const resetBuild = () => {
    if (!confirmingReset.value) {
        confirmingReset.value = true
        clearTimeout(resetTimer)
        resetTimer = setTimeout(() => (confirmingReset.value = false), 4000)
        return
    }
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
    if (!confirmed.value || reg.submitting.value) return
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

watch(step, () => (buildTab.value = 'attributes'))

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
    <div class="cr" :class="{ 'is-flow': reg.status.value === 'valid' && !reg.submitted.value }">
        <header class="cr__bar">
            <div class="cr__brand">
                <img :src="crest" alt="" width="28" height="29" />
                <span>Mekalista Creator</span>
            </div>
            <ol v-if="reg.status.value === 'valid' && !reg.submitted.value" class="cr__steps" aria-label="Steps">
                <li v-for="item in STEPS" :key="item.id" :class="{ 'is-current': item.id === step, 'is-done': item.id < step }">
                    <button type="button" :disabled="!reachable(item.id)" :aria-current="item.id === step ? 'step' : undefined" @click="go(item.id)">
                        <span class="cr__step-num num">{{ item.id }}</span>
                        <span class="cr__step-label">{{ item.label }}</span>
                    </button>
                </li>
            </ol>
            <div class="cr__bar-end">
                <span v-if="expiry && !reg.submitted.value" class="cr__expiry">{{ expiry }}</span>
                <button class="cr__exit" type="button" @click="exit">Exit</button>
            </div>
            <div v-if="confirmingExit" class="cr__exit-confirm" role="alertdialog" aria-labelledby="exit-title">
                <p id="exit-title">Leave the creator? Your build is saved on this device for this invitation<template v-if="reg.photo.value">, but your photo isn't</template>.</p>
                <div>
                    <button class="cr__link" type="button" @click="confirmingExit = false">Stay</button>
                    <button class="btn btn--primary btn--sm" type="button" @click="exit">Leave</button>
                </div>
            </div>
        </header>

        <main class="cr__main">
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
                    <p class="cr__kicker">Player submitted</p>
                    <h1 class="cr__title">Welcome to the squad.</h1>
                    <p class="cr__lead">{{ finalPlayer.name }} is in. Your card appears on the site once the club publishes it.</p>
                    <div class="cr__done-actions">
                        <button class="btn btn--primary btn--sm" type="button" :disabled="share.state.value === 'working'" @click="downloadCard">Download card</button>
                        <button v-if="share.canNativeShare()" class="btn btn--ghost btn--sm" type="button" :disabled="share.state.value === 'working'" @click="shareCard">Share</button>
                        <RouterLink to="/" class="cr__link">Back to Mekal FC</RouterLink>
                    </div>
                    <p class="cr__muted" aria-live="polite">{{ share.state.value === 'working' ? 'Preparing your card…' : share.message.value && share.state.value !== 'idle' ? share.message.value : '' }}</p>
                </div>
            </div>

            <div v-else-if="reg.status.value !== 'valid'" class="cr__state">
                <template v-if="reg.status.value === 'used'">
                    <h1 class="cr__title">This Mekalista is already in.</h1>
                    <p class="cr__lead">A player has already been submitted with this invitation. If something needs changing, let the club know.</p>
                </template>
                <template v-else-if="reg.status.value === 'expired'">
                    <h1 class="cr__title">This invitation has expired.</h1>
                    <p class="cr__lead">Invitations last 24 hours once opened. Ask the club for a new link.</p>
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

            <div v-else class="cr__workspace" :class="{ 'is-review': step === 4 }">
                <section class="cr__form">
                    <div class="cr__mini" :class="{ 'is-open': previewExpanded }">
                        <button class="cr__mini-bar" type="button" :aria-expanded="previewExpanded" aria-controls="mini-card" @click="previewExpanded = !previewExpanded">
                            <span class="cr__mini-ovr num">{{ reg.overall.value ?? '—' }}</span>
                            <span class="cr__mini-who">
                                <strong>{{ draft.displayName.trim() || 'Your name' }}</strong>
                                <span>{{ draft.position ?? 'No position' }}<template v-if="step > 1"> · {{ reg.spend.value.remaining }} PP left</template></span>
                            </span>
                            <span class="cr__mini-toggle">{{ previewExpanded ? 'Hide card' : 'Show card' }}</span>
                        </button>
                        <div v-if="previewExpanded" id="mini-card" class="cr__mini-card">
                            <PlayerCard :player="reg.previewPlayer.value" variant="full" :holo="false" />
                        </div>
                    </div>

                    <template v-if="step === 1">
                        <h1 class="cr__title">Create your identity.</h1>
                        <div class="cr__grid">
                            <label class="cr__field">
                                <span>Full name</span>
                                <input v-model="draft.fullName" type="text" maxlength="80" autocomplete="name" placeholder="Muhammad Arif bin Ahmad" />
                            </label>
                            <label class="cr__field">
                                <span>Card name</span>
                                <input v-model="draft.displayName" type="text" maxlength="20" autocomplete="nickname" placeholder="Arif" />
                                <small>Up to 20 characters, shown on your card.</small>
                            </label>
                        </div>
                        <div class="cr__field">
                            <span id="state-label">State of origin</span>
                            <StateSelector v-model="stateId" aria-labelledby="state-label" />
                        </div>
                        <div class="cr__field">
                            <span>Photo</span>
                            <div class="cr__photo">
                                <img class="cr__photo-thumb" :src="reg.photoUrl.value ?? placeholder" alt="" width="64" height="80" />
                                <div class="cr__photo-body">
                                    <p>{{ reg.photo.value ? 'Photo added.' : 'Using the default Mekal portrait.' }}</p>
                                    <small v-if="reg.restoredDraft.value && !reg.photo.value">Photos aren't saved between visits.</small>
                                    <div class="cr__photo-actions">
                                        <button class="cr__link" type="button" @click="editor?.choose()">{{ reg.photo.value ? 'Replace' : 'Upload photo' }}</button>
                                        <button v-if="reg.photo.value" class="cr__link" type="button" @click="editor?.edit()">Edit</button>
                                        <button v-if="reg.photo.value" class="cr__link cr__link--muted" type="button" @click="reg.setPhoto(null)">Use default</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </template>

                    <template v-else-if="step === 2">
                        <h1 class="cr__title">Find your position.</h1>
                        <PositionPicker :primary="draft.position" :secondary="draft.secondaryPositions" :max-secondary="config.maximumSecondaryPositions" @primary="choosePrimary" @secondary="reg.toggleSecondary" />
                        <div v-if="pendingType" class="cr__confirm" role="alertdialog" aria-labelledby="type-switch">
                            <p id="type-switch">Switching to {{ pendingType === 'GK' ? 'goalkeeper' : 'an outfield player' }} resets your build. Your {{ reg.spend.value.total }} PP are refunded.</p>
                            <div>
                                <button class="btn btn--primary btn--sm" type="button" @click="confirmTypeSwitch">Switch and reset</button>
                                <button class="cr__link" type="button" @click="pendingType = null">Keep current</button>
                            </div>
                        </div>
                        <div class="cr__grid">
                            <div class="cr__field">
                                <span id="foot-label">Preferred foot</span>
                                <div class="cr__segmented" role="radiogroup" aria-labelledby="foot-label">
                                    <button v-for="foot in (['left', 'right', 'both'] as const)" :key="foot" type="button" role="radio" :aria-checked="draft.preferredFoot === foot" @click="draft.preferredFoot = foot">{{ foot[0]!.toUpperCase() + foot.slice(1) }}</button>
                                </div>
                            </div>
                            <label class="cr__field">
                                <span>Jersey number <em>optional</em></span>
                                <input v-model="shirt" type="number" inputmode="numeric" min="1" max="99" placeholder="10" />
                            </label>
                        </div>
                    </template>

                    <template v-else-if="step === 3">
                        <h1 class="cr__title">Build your game.</h1>

                        <div class="cr__budget" role="status" aria-live="polite">
                            <div class="cr__budget-main">
                                <p class="cr__budget-left"><strong class="num">{{ reg.spend.value.remaining }}</strong> PP left</p>
                                <p class="cr__budget-meta"><span class="num">{{ reg.spend.value.total }}</span> spent of {{ config.initialPoints }} · OVR <strong class="num">{{ reg.overall.value }}</strong> {{ draft.position }}</p>
                            </div>
                            <button class="cr__link" :class="{ 'is-danger': confirmingReset }" type="button" @click="resetBuild">{{ confirmingReset ? 'Tap again to reset' : 'Reset' }}</button>
                            <span class="cr__budget-bar" aria-hidden="true"><span :style="{ transform: `scaleX(${1 - spentShare})` }" /></span>
                        </div>

                        <div class="cr__tabs" role="tablist" aria-label="Build">
                            <button type="button" role="tab" :aria-selected="buildTab === 'attributes'" @click="buildTab = 'attributes'">Attributes</button>
                            <button type="button" role="tab" :aria-selected="buildTab === 'playstyles'" @click="buildTab = 'playstyles'">Playstyles <span class="num">{{ draft.playstyles.length }}/{{ config.maximumPlaystyles }}</span></button>
                        </div>

                        <section v-show="buildTab === 'attributes'" class="cr__attrs" aria-label="Attributes">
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
                                    <p :id="`reduce-${key}`">Lowering {{ labels[key] }} to {{ pendingReduction.value }} removes {{ brokenNames }} (+{{ brokenRefund }} PP back).</p>
                                    <div>
                                        <button class="btn btn--primary btn--sm" type="button" @click="confirmReduction">Remove and lower</button>
                                        <button class="cr__link" type="button" @click="pendingReduction = null">Keep it</button>
                                    </div>
                                </div>
                            </template>
                        </section>

                        <PlaystyleShop v-show="buildTab === 'playstyles'" :registration="reg" />
                    </template>

                    <template v-else>
                        <h1 class="cr__title">Ready to represent.</h1>

                        <div class="cr__review-card">
                            <PlayerCard :player="reg.previewPlayer.value" variant="full" />
                        </div>

                        <section class="cr__sum" aria-labelledby="sum-identity">
                            <header><h2 id="sum-identity">Identity</h2><button class="cr__link" type="button" @click="go(1)">Edit</button></header>
                            <p class="cr__sum-name">{{ draft.displayName }} <span>{{ draft.fullName }}</span></p>
                            <p class="cr__sum-line"><StateFlag :id="draft.stateOfOrigin" :height="12" show-name /></p>
                        </section>

                        <section class="cr__sum" aria-labelledby="sum-position">
                            <header><h2 id="sum-position">Position</h2><button class="cr__link" type="button" @click="go(2)">Edit</button></header>
                            <p class="cr__sum-line">
                                <strong>{{ draft.position }}</strong> {{ draft.position ? POSITION_NAMES[draft.position] : '' }}<template v-if="draft.secondaryPositions.length"> · also {{ draft.secondaryPositions.join(', ') }}</template>
                            </p>
                            <p class="cr__sum-line cr__muted">
                                <span class="cr__cap">{{ draft.preferredFoot }}</span> foot<template v-if="draft.shirtNumber"> · #{{ draft.shirtNumber }}</template>
                            </p>
                        </section>

                        <section class="cr__sum" aria-labelledby="sum-build">
                            <header><h2 id="sum-build">Build · OVR <span class="num">{{ reg.overall.value }}</span></h2><button class="cr__link" type="button" @click="go(3)">Edit</button></header>
                            <dl class="cr__sum-attrs">
                                <div v-for="key in ATTRIBUTES" :key="key"><dt>{{ labels[key] }}</dt><dd class="num">{{ draft.attributes[key] }}</dd></div>
                            </dl>
                            <ul v-if="equipped.length" class="cr__sum-styles">
                                <li v-for="playstyle in equipped" :key="playstyle.id"><PlaystyleIcon :id="playstyle.id" :size="24" :tooltip="false" />{{ playstyle.name }}</li>
                            </ul>
                            <p v-else class="cr__muted">No playstyles.</p>
                            <p class="cr__sum-line cr__muted"><span class="num">{{ reg.spend.value.total }}</span> PP spent · <span class="num">{{ reg.spend.value.remaining }}</span> PP left</p>
                        </section>

                        <p v-if="reg.spend.value.remaining > 0" class="cr__warning">{{ reg.spend.value.remaining }} PP unspent. Unused points are lost after submitting.</p>
                        <p v-if="!reg.photo.value" class="cr__muted">No photo, so your card uses the default Mekal portrait.</p>

                        <label class="cr__check">
                            <input v-model="confirmed" type="checkbox" />
                            <span>My details and build are correct. I understand that submitting is final and my player can't be changed afterwards.</span>
                        </label>
                        <div v-if="reg.submitError.value" class="cr__error" role="alert">
                            <p>{{ reg.submitError.value }}</p>
                            <ul v-if="reg.submitDetails.value.length"><li v-for="detail in reg.submitDetails.value" :key="detail">{{ detail }}</li></ul>
                        </div>
                    </template>
                </section>

                <PhotoEditor ref="editor" @confirm="reg.setPhoto" />

                <aside class="cr__preview" aria-label="Card preview">
                    <PlayerCard :player="reg.previewPlayer.value" variant="full" />
                    <p class="cr__preview-meta">
                        <template v-if="step === 1">Your card updates as you go.</template>
                        <template v-else><span class="num">{{ reg.spend.value.remaining }}</span> PP left · {{ draft.playstyles.length }} playstyles</template>
                    </p>
                </aside>
            </div>
        </main>

        <footer v-if="reg.status.value === 'valid' && !reg.submitted.value" class="cr__nav">
            <div class="cr__nav-inner">
                <button class="btn btn--ghost btn--sm" type="button" :disabled="step === 1" @click="go((step - 1) as RegistrationStep)">Back</button>
                <p v-if="continueHint" class="cr__nav-hint">{{ continueHint }}</p>
                <button v-if="step < 4" class="btn btn--primary btn--sm cr__next" type="button" :disabled="!canContinue" @click="go((step + 1) as RegistrationStep)">Continue</button>
                <button v-else class="btn btn--primary btn--sm cr__next" type="button" :disabled="!confirmed || reg.submitting.value" :aria-busy="reg.submitting.value" @click="submit">{{ reg.submitting.value ? 'Submitting…' : 'Submit player' }}</button>
            </div>
        </footer>
    </div>
</template>

<style scoped>
.cr {
    --cr-bar: 56px;
    --cr-nav: 64px;
    --cr-max: 1180px;

    min-height: 100svh;
    background: var(--c-canvas);
}

.cr__bar {
    position: sticky;
    top: 0;
    z-index: 40;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-4);
    min-height: var(--cr-bar);
    padding: 0 max(var(--space-4), calc((100% - var(--cr-max)) / 2));
    border-bottom: 1px solid var(--c-line);
    background: rgb(9 11 14 / 0.94);
    backdrop-filter: blur(8px);
}

.cr__brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fs-small);
    font-weight: 750;
}

.cr__steps {
    display: flex;
    justify-content: center;
    gap: var(--space-1);
    list-style: none;
}

.cr__steps button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--c-text-faint);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.cr__steps button:disabled {
    cursor: default;
}

.cr__steps .is-done button {
    color: var(--c-text-muted);
}

.cr__steps .is-current button {
    color: var(--c-text);
}

.cr__step-num {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 1px solid currentColor;
    border-radius: 50%;
    font-size: 0.6875rem;
}

.cr__steps .is-current .cr__step-num {
    border-color: var(--c-accent);
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.cr__steps .is-done .cr__step-num {
    border-color: var(--c-accent);
    color: var(--c-accent);
}

.cr__steps li + li::before {
    content: '';
    display: inline-block;
    width: 16px;
    height: 1px;
    margin-right: var(--space-1);
    vertical-align: middle;
    background: var(--c-line-strong);
}

.cr__bar-end {
    display: flex;
    align-items: center;
    gap: var(--space-4);
}

.cr__expiry {
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.cr__exit {
    min-height: 36px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.cr__exit:hover {
    border-color: var(--c-line-strong);
}

.cr__exit-confirm {
    position: absolute;
    top: calc(100% + 8px);
    right: max(var(--space-4), calc((100% - var(--cr-max)) / 2));
    display: grid;
    gap: var(--space-3);
    width: min(340px, calc(100% - 32px));
    padding: var(--space-4);
    border: 1px solid var(--c-line-strong);
    border-radius: 8px;
    background: var(--c-surface-raised);
    font-size: var(--fs-small);
}

.cr__exit-confirm div {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-4);
}

.cr__main {
    width: min(var(--cr-max), 100% - 32px);
    margin: 0 auto;
    padding: var(--space-5) 0 calc(var(--cr-nav) + var(--space-6));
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

.cr__kicker {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-accent);
}

.cr__title {
    font-size: clamp(1.5rem, 1.2rem + 1.2vw, 2rem);
    font-stretch: 75%;
    font-weight: 850;
    line-height: 1.05;
}

.cr__lead {
    font-size: var(--fs-body);
    color: var(--c-text-muted);
}

.cr__muted {
    font-size: var(--fs-small);
    color: var(--c-text-faint);
}

.cr__link {
    min-height: 32px;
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

.cr__link--muted {
    color: var(--c-text-muted);
}

.cr__link.is-danger {
    color: var(--c-danger);
}

.cr__link:focus-visible,
.cr__exit:focus-visible,
.cr__steps button:focus-visible,
.cr__tabs button:focus-visible,
.cr__segmented button:focus-visible,
.cr__mini-bar:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.cr__workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
    gap: var(--space-7);
    align-items: start;
}

.cr__form {
    display: grid;
    align-content: start;
    gap: var(--space-4);
    min-width: 0;
}

.cr__preview {
    position: sticky;
    top: calc(var(--cr-bar) + var(--space-5));
    display: grid;
    justify-items: center;
    gap: var(--space-3);
    max-height: calc(100svh - var(--cr-bar) - var(--cr-nav) - var(--space-6));
}

.cr__preview :deep(.card) {
    --w: min(300px, calc((100svh - var(--cr-bar) - var(--cr-nav) - 120px) * 0.69));
}

.is-review .cr__preview :deep(.card) {
    --w: min(340px, calc((100svh - var(--cr-bar) - var(--cr-nav) - 100px) * 0.69));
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

.cr__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
}

.cr__field {
    display: grid;
    gap: 6px;
    min-width: 0;
}

.cr__field > span {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.cr__field em {
    font-style: normal;
    font-weight: 500;
    color: var(--c-text-faint);
}

.cr__field input {
    width: 100%;
    min-height: 42px;
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: 6px;
    background: var(--c-surface-sunken);
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-body);
}

.cr__field input:focus {
    outline: none;
    border-color: var(--c-accent);
}

.cr__field small {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.cr__photo {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-3);
    border: 1px solid var(--c-line);
    border-radius: 8px;
}

.cr__photo-thumb {
    width: 64px;
    height: 80px;
    flex: none;
    border-radius: 6px;
    object-fit: cover;
    object-position: 50% 0;
    background: var(--c-surface);
}

.cr__photo-body {
    display: grid;
    gap: 2px;
    font-size: var(--fs-small);
}

.cr__photo-body small {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.cr__photo-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
}

.cr__segmented {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--c-line);
    border-radius: 6px;
}

.cr__segmented button {
    min-height: 36px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.cr__segmented button[aria-checked='true'] {
    background: var(--c-accent);
    color: var(--c-on-accent);
}

.cr__confirm {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line-strong);
    border-radius: 8px;
    background: var(--c-surface);
    font-size: var(--fs-small);
}

.cr__confirm div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4);
}

.cr__budget {
    position: sticky;
    top: var(--cr-bar);
    z-index: 5;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    padding: var(--space-3) 0;
    background: var(--c-canvas);
}

.cr__budget-left {
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.cr__budget-left strong {
    margin-right: 4px;
    font-size: 1.75rem;
    font-stretch: 62%;
    font-weight: 900;
    line-height: 1;
    color: var(--c-accent);
}

.cr__budget-meta {
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.cr__budget-meta strong {
    color: var(--c-text);
}

.cr__budget-bar {
    grid-column: 1 / -1;
    height: 4px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--c-line-strong);
}

.cr__budget-bar span {
    display: block;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left;
    transition: transform var(--dur-fast) var(--ease-out);
}

.cr__tabs {
    display: flex;
    gap: var(--space-5);
    border-bottom: 1px solid var(--c-line);
}

.cr__tabs button {
    min-height: 40px;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 700;
    cursor: pointer;
}

.cr__tabs button .num {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.cr__tabs button[aria-selected='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.cr__attrs {
    display: grid;
}

.cr__attrs .cr__confirm {
    margin-block: var(--space-2);
}

.cr__review-card {
    display: none;
}

.cr__sum {
    display: grid;
    gap: var(--space-1);
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--c-line);
}

.cr__sum header {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.cr__sum h2 {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--c-text-muted);
}

.cr__sum h2 .num {
    color: var(--c-text);
}

.cr__sum-name {
    font-size: 1.125rem;
    font-weight: 800;
}

.cr__sum-name span {
    margin-left: var(--space-2);
    font-size: var(--fs-small);
    font-weight: 500;
    color: var(--c-text-muted);
}

.cr__sum-line {
    font-size: var(--fs-small);
}

.cr__cap {
    text-transform: capitalize;
}

.cr__sum-attrs {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-2);
    margin: var(--space-1) 0;
}

.cr__sum-attrs div {
    display: grid;
}

.cr__sum-attrs dt {
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--c-text-faint);
}

.cr__sum-attrs dd {
    font-size: 1.25rem;
    font-stretch: 62%;
    font-weight: 900;
}

.cr__sum-styles {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    list-style: none;
    font-size: var(--fs-small);
}

.cr__sum-styles li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.cr__warning {
    font-size: var(--fs-small);
    color: var(--c-accent);
}

.cr__check {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--space-3);
    font-size: var(--fs-small);
    cursor: pointer;
}

.cr__check input {
    width: 18px;
    height: 18px;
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

.cr__nav {
    position: fixed;
    inset: auto 0 0;
    z-index: 40;
    border-top: 1px solid var(--c-line);
    background: rgb(9 11 14 / 0.96);
    backdrop-filter: blur(8px);
}

.cr__nav-inner {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    width: min(var(--cr-max), 100% - 32px);
    min-height: var(--cr-nav);
    margin: 0 auto;
    padding-bottom: env(safe-area-inset-bottom);
}

.cr__nav-hint {
    flex: 1;
    font-size: var(--fs-small);
    color: var(--c-text-muted);
    text-align: right;
}

.cr__next {
    margin-left: auto;
}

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
    animation: cr-reveal 900ms var(--ease-out) both;
}

.cr__done-card :deep(.card) {
    --w: min(320px, 80vw);
}

.cr__done-copy {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    animation: cr-rise 600ms 300ms var(--ease-out) both;
}

.cr__done-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-4);
}

@keyframes cr-reveal {
    from {
        opacity: 0;
        transform: perspective(900px) rotateY(-70deg) scale(0.9);
    }
}

@keyframes cr-rise {
    from {
        opacity: 0;
        transform: translateY(12px);
    }
}

@media (max-width: 1080px) {
    .cr__bar {
        grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .cr__step-label {
        display: none;
    }

    .cr__steps .is-current .cr__step-label {
        display: inline;
    }
}

@media (max-width: 900px) {
    .cr {
        --cr-nav: 60px;
    }

    .cr__expiry {
        display: none;
    }

    .cr__workspace {
        grid-template-columns: minmax(0, 1fr);
    }

    .cr__preview {
        display: none;
    }

    .cr__mini {
        display: grid;
        border: 1px solid var(--c-line);
        border-radius: 8px;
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
        font-size: 1.5rem;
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
        font-size: 0.75rem;
        font-weight: 650;
        color: var(--c-accent);
    }

    .cr__mini-card {
        display: grid;
        justify-items: center;
        padding: 0 var(--space-3) var(--space-4);
    }

    .cr__mini-card :deep(.card) {
        --w: min(240px, 70vw);
    }

    .is-review .cr__mini {
        display: none;
    }

    .cr__review-card {
        display: grid;
        justify-items: center;
    }

    .cr__review-card :deep(.card) {
        --w: min(260px, 72vw);
    }

    .cr__done {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        gap: var(--space-5);
        text-align: center;
    }

    .cr__done-copy {
        justify-items: center;
    }
}

@media (max-width: 640px) {
    .cr__brand span {
        display: none;
    }

    .cr__grid {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
    }

    .cr__sum-attrs {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .cr__nav-hint {
        display: none;
    }
}

@media (prefers-reduced-motion: reduce) {
    .cr__done-card,
    .cr__done-copy {
        animation: none;
    }

    .cr__budget-bar span {
        transition: none;
    }
}
</style>
