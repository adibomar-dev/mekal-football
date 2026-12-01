<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ImagePlus, Move, RotateCcw, Square, Upload, UserRound, WandSparkles, X, ZoomIn, ZoomOut } from 'lucide-vue-next'
import PlayerCard from '@/components/cards/PlayerCard.vue'
import { PHOTO_RULES } from '@/config/playerBuild'
import type { Player } from '@/types/player'
import { encodeFinal, optimizePhoto, PHOTO_CLIENT, readImage, removeBackground } from '@/utils/photoProcessing'
import { clampPlacement, DEFAULT_PLACEMENT, placePortrait, PORTRAIT_OUTPUT, PORTRAIT_ZOOM_RANGE, type PortraitPlacement } from '@/utils/portraitFrame'

const props = defineProps<{ player: Player }>()
const emit = defineEmits<{ confirm: [photo: Blob | null] }>()

const ACCEPT = PHOTO_CLIENT.acceptedTypes.join(',')
const RAW_LIMIT_MB = 25
const NUDGE = 0.04

type Source = { blob: Blob; url: string; image: HTMLImageElement; transparent: boolean }
type View = 'original' | 'cutout'
type Snapshot = { original: Source; cutout: Source | null; view: View; placement: PortraitPlacement }
type Status = { kind: 'idle' } | { kind: 'reading' } | { kind: 'preparing'; almost: boolean } | { kind: 'downloading'; progress: number } | { kind: 'processing' } | { kind: 'saving' }
type Notice = { tone: 'error' | 'warning' | 'success'; text: string } | null

const open = ref(false)
const input = ref<HTMLInputElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const dialog = ref<HTMLElement | null>(null)
const original = shallowRef<Source | null>(null)
const cutout = shallowRef<Source | null>(null)
const view = ref<View>('original')
const placement = ref<PortraitPlacement>({ ...DEFAULT_PLACEMENT })
const status = ref<Status>({ kind: 'idle' })
const notice = ref<Notice>(null)
let committed: Snapshot | null = null
let generation = 0
let drag: { x: number; y: number; start: PortraitPlacement; box: DOMRect } | null = null

const active = computed(() => (view.value === 'cutout' && cutout.value ? cutout.value : original.value))
const busy = computed(() => status.value.kind !== 'idle')
const removing = computed(() => ['preparing', 'downloading', 'processing'].includes(status.value.kind))
const zoomPercent = computed(() => Math.round(placement.value.zoom * 100))
const moved = computed(() => placement.value.zoom !== 1 || placement.value.x !== 0 || placement.value.y !== 0)

const dimensions = (source: Source) => ({ width: source.image.naturalWidth, height: source.image.naturalHeight })

const frame = computed(() => (active.value ? placePortrait(dimensions(active.value), placement.value) : null))
const previewPlayer = computed<Player>(() => ({ ...props.player, avatarUrl: active.value?.url ?? null }))

const statusText = computed(() => {
    const current = status.value
    if (current.kind === 'reading') return 'Loading your photo…'
    if (current.kind === 'preparing') return current.almost ? 'Almost there…' : 'Getting ready…'
    if (current.kind === 'downloading') return `Getting ready… ${current.progress}%`
    if (current.kind === 'processing') return 'Removing the background…'
    if (current.kind === 'saving') return 'Saving…'
    return null
})

const makeSource = async (blob: Blob, transparent: boolean): Promise<Source> => ({ blob, url: URL.createObjectURL(blob), image: await readImage(blob), transparent })

const isKept = (source: Source | null) => Boolean(source && committed && (committed.original === source || committed.cutout === source))

const release = (source: Source | null) => {
    if (source && !isKept(source)) URL.revokeObjectURL(source.url)
}

const setPlacement = (next: PortraitPlacement) => {
    placement.value = active.value ? clampPlacement(dimensions(active.value), next) : { ...DEFAULT_PLACEMENT }
}

const resetFrame = () => {
    placement.value = { ...DEFAULT_PLACEMENT }
}

const show = async () => {
    open.value = true
    await nextTick()
    dialog.value?.focus()
}

const choose = () => input.value?.click()

const load = async (file: File) => {
    notice.value = null
    if (!(PHOTO_CLIENT.acceptedTypes as readonly string[]).includes(file.type)) return void (notice.value = { tone: 'error', text: 'Use a JPEG, PNG or WebP photo.' })
    if (file.size > RAW_LIMIT_MB * 1024 * 1024) return void (notice.value = { tone: 'error', text: `That photo is over ${RAW_LIMIT_MB} MB. Try a smaller one.` })
    const ticket = ++generation
    status.value = { kind: 'reading' }
    try {
        const source = await makeSource(await optimizePhoto(file), file.type === 'image/png')
        if (ticket !== generation) return release(source)
        if (source.image.naturalWidth < PHOTO_RULES.minWidth || source.image.naturalHeight < PHOTO_RULES.minHeight) {
            release(source)
            notice.value = { tone: 'error', text: 'That photo is too small. Use one at least 300 × 300 pixels.' }
            return
        }
        release(original.value)
        release(cutout.value)
        original.value = source
        cutout.value = null
        view.value = 'original'
        resetFrame()
    } catch {
        if (ticket === generation) notice.value = { tone: 'error', text: 'That photo could not be opened. Try a different one.' }
    } finally {
        if (ticket === generation) status.value = { kind: 'idle' }
    }
}

const openWith = async (file: File) => {
    await show()
    await load(file)
}

const edit = () => show()

const onFile = async (event: Event) => {
    const target = event.target as HTMLInputElement
    const file = target.files?.[0]
    target.value = ''
    if (!file) return
    if (!open.value) await show()
    await load(file)
}

const coverage = (image: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 60
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return 0.5
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let solid = 0
    for (let index = 3; index < data.length; index += 4) if ((data[index] ?? 0) > 128) solid += 1
    return solid / (canvas.width * canvas.height)
}

const startRemoval = async () => {
    const source = original.value
    if (!source || busy.value) return
    notice.value = null
    const ticket = ++generation
    status.value = { kind: 'preparing', almost: false }
    try {
        const blob = await removeBackground(source.blob, (progress) => {
            if (ticket !== generation) return
            if (progress.stage === 'download') {
                const value = Math.round(progress.progress)
                status.value = value >= 100 ? { kind: 'preparing', almost: true } : { kind: 'downloading', progress: value }
            } else {
                status.value = { kind: 'processing' }
            }
        })
        if (ticket !== generation || original.value !== source) return
        const result = await makeSource(blob, true)
        if (ticket !== generation || original.value !== source) return URL.revokeObjectURL(result.url)
        const share = coverage(result.image)
        if (share < 0.04) {
            URL.revokeObjectURL(result.url)
            notice.value = { tone: 'warning', text: "Couldn't spot you in this one, so we kept your original." }
            return
        }
        release(cutout.value)
        cutout.value = result
        if (share > 0.96) {
            // Barely anything was removed: keep showing the original, but let the player compare.
            notice.value = { tone: 'warning', text: "The background didn't come off cleanly, so we kept your original." }
            return
        }
        view.value = 'cutout'
        setPlacement(placement.value)
        notice.value = { tone: 'success', text: 'Background removed.' }
    } catch (cause) {
        if (ticket === generation && cause) notice.value = { tone: 'error', text: "Background removal didn't work this time. We kept your original." }
    } finally {
        if (ticket === generation) status.value = { kind: 'idle' }
    }
}

const stopRemoval = () => {
    generation += 1
    status.value = { kind: 'idle' }
    showVersion('original')
}

const showVersion = (next: View) => {
    if (next === 'cutout' && !cutout.value) return
    view.value = next
    setPlacement(placement.value)
}

const render = async () => {
    const source = active.value
    if (!source) return null
    const canvas = document.createElement('canvas')
    canvas.width = PORTRAIT_OUTPUT.width
    canvas.height = PORTRAIT_OUTPUT.height
    const context = canvas.getContext('2d')
    if (!context) return null
    const rect = placePortrait(dimensions(source), placement.value)
    context.drawImage(source.image, rect.x * canvas.width, rect.y * canvas.height, rect.width * canvas.width, rect.height * canvas.height)
    // Areas the photo does not reach stay transparent, so keep a format that supports it.
    const covers = rect.x <= 0 && rect.y <= 0 && rect.x + rect.width >= 1 && rect.y + rect.height >= 1
    return encodeFinal(canvas, source.transparent || !covers)
}

const close = () => {
    open.value = false
    drag = null
}

const confirm = async () => {
    if (!original.value || busy.value) return
    status.value = { kind: 'saving' }
    const blob = await render()
    status.value = { kind: 'idle' }
    if (!blob) return void (notice.value = { tone: 'error', text: 'That photo is still too large after compression. Try a different one.' })
    const previous = committed
    committed = { original: original.value, cutout: cutout.value, view: view.value, placement: { ...placement.value } }
    if (previous) {
        if (previous.original !== committed.original && previous.original !== committed.cutout) URL.revokeObjectURL(previous.original.url)
        if (previous.cutout && previous.cutout !== committed.cutout && previous.cutout !== committed.original) URL.revokeObjectURL(previous.cutout.url)
    }
    emit('confirm', blob)
    close()
}

const cancel = () => {
    generation += 1
    status.value = { kind: 'idle' }
    notice.value = null
    release(original.value)
    release(cutout.value)
    original.value = committed?.original ?? null
    cutout.value = committed?.cutout ?? null
    view.value = committed?.view ?? 'original'
    placement.value = { ...(committed?.placement ?? DEFAULT_PLACEMENT) }
    close()
}

const useDefault = () => {
    generation += 1
    status.value = { kind: 'idle' }
    notice.value = null
    const previous = committed
    committed = null
    release(original.value)
    release(cutout.value)
    if (previous) {
        URL.revokeObjectURL(previous.original.url)
        if (previous.cutout) URL.revokeObjectURL(previous.cutout.url)
    }
    original.value = null
    cutout.value = null
    resetFrame()
    emit('confirm', null)
    close()
}

// The card window is exactly the portrait box, so drag distance maps to window fractions.
const portraitBox = () => stage.value?.querySelector('.card__portrait')?.getBoundingClientRect() ?? null

const onPointerDown = (event: PointerEvent) => {
    const box = portraitBox()
    if (!active.value || busy.value || !box) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY, start: { ...placement.value }, box }
}

const onPointerMove = (event: PointerEvent) => {
    if (!drag) return
    setPlacement({ zoom: drag.start.zoom, x: drag.start.x + (event.clientX - drag.x) / drag.box.width, y: drag.start.y + (event.clientY - drag.y) / drag.box.height })
}

const onPointerUp = () => {
    drag = null
}

const nudge = (dx: number, dy: number) => setPlacement({ ...placement.value, x: placement.value.x + dx, y: placement.value.y + dy })

const onZoom = (event: Event) => setPlacement({ ...placement.value, zoom: Number((event.target as HTMLInputElement).value) })

watch(open, (value) => document.documentElement.classList.toggle('is-photo-editing', value))

onBeforeUnmount(() => {
    generation += 1
    document.documentElement.classList.remove('is-photo-editing')
    const urls = new Set([original.value, cutout.value, committed?.original, committed?.cutout].filter(Boolean).map((source) => source!.url))
    urls.forEach((url) => URL.revokeObjectURL(url))
})

defineExpose({ openWith, edit, choose })
</script>

<template>
    <input ref="input" class="sr-only" type="file" :accept="ACCEPT" tabindex="-1" aria-hidden="true" @change="onFile" />
    <Teleport to="body">
        <div v-if="open" class="editor" @click.self="cancel">
            <div ref="dialog" class="editor__panel" role="dialog" aria-modal="true" aria-labelledby="editor-title" tabindex="-1" @keydown.esc="cancel">
                <header class="editor__head">
                    <h2 id="editor-title">Your portrait</h2>
                    <button class="editor__close" type="button" aria-label="Cancel and close" @click="cancel">
                        <X :size="20" aria-hidden="true" />
                    </button>
                </header>

                <div class="editor__body">
                    <div
                        ref="stage"
                        class="editor__stage"
                        :class="{ 'is-draggable': active && !busy, 'is-busy': busy }"
                        :tabindex="active ? 0 : -1"
                        :aria-label="active ? 'Portrait position. Drag, or use the arrow keys, to reposition.' : undefined"
                        @pointerdown="onPointerDown"
                        @pointermove="onPointerMove"
                        @pointerup="onPointerUp"
                        @pointercancel="onPointerUp"
                        @keydown.left.prevent="nudge(-NUDGE, 0)"
                        @keydown.right.prevent="nudge(NUDGE, 0)"
                        @keydown.up.prevent="nudge(0, -NUDGE)"
                        @keydown.down.prevent="nudge(0, NUDGE)"
                    >
                        <PlayerCard :player="previewPlayer" :portrait-frame="frame" variant="full" :holo="false" />
                        <span v-if="busy" class="editor__spinner" aria-hidden="true" />
                        <p v-if="active && !busy" class="editor__drag-hint" aria-hidden="true"><Move :size="14" />Drag to adjust</p>
                    </div>

                    <div class="editor__side">
                        <button v-if="!original" class="editor__upload" type="button" :disabled="busy" @click="choose">
                            <ImagePlus :size="22" aria-hidden="true" />
                            Choose a photo
                        </button>

                        <div v-if="cutout" class="editor__versions" role="radiogroup" aria-label="Photo version">
                            <button type="button" role="radio" :aria-checked="view === 'original'" :disabled="busy" @click="showVersion('original')">Original</button>
                            <button type="button" role="radio" :aria-checked="view === 'cutout'" :disabled="busy" @click="showVersion('cutout')">No background</button>
                        </div>

                        <div v-if="active" class="editor__zoom">
                            <label for="portrait-zoom">Zoom <span class="num">{{ zoomPercent }}%</span></label>
                            <div class="editor__zoom-row">
                                <ZoomOut :size="18" aria-hidden="true" />
                                <input id="portrait-zoom" type="range" :min="PORTRAIT_ZOOM_RANGE.min" :max="PORTRAIT_ZOOM_RANGE.max" step="0.01" :value="placement.zoom" :disabled="busy" @input="onZoom" />
                                <ZoomIn :size="18" aria-hidden="true" />
                            </div>
                        </div>

                        <p v-if="statusText" class="editor__notice is-status" role="status" aria-live="polite">
                            <span class="editor__notice-spin" aria-hidden="true" />
                            <span>{{ statusText }}</span>
                            <span v-if="status.kind === 'downloading'" class="editor__bar" aria-hidden="true"><span :style="{ transform: `scaleX(${status.progress / 100})` }" /></span>
                        </p>
                        <p v-else-if="notice" class="editor__notice" :class="`is-${notice.tone}`" :role="notice.tone === 'error' ? 'alert' : 'status'">{{ notice.text }}</p>

                        <div class="editor__tools">
                            <button v-if="original" class="editor__tool" type="button" :disabled="busy || !moved" @click="resetFrame"><RotateCcw :size="18" aria-hidden="true" />Reset position</button>
                            <button v-if="original && !cutout && !removing" class="editor__tool" type="button" :disabled="busy" @click="startRemoval"><WandSparkles :size="18" aria-hidden="true" />Remove background</button>
                            <button v-if="removing" class="editor__tool" type="button" @click="stopRemoval"><Square :size="18" aria-hidden="true" />Stop</button>
                            <button v-if="original" class="editor__tool" type="button" :disabled="busy" @click="choose"><Upload :size="18" aria-hidden="true" />Replace photo</button>
                            <button class="editor__tool" type="button" :disabled="busy" @click="useDefault"><UserRound :size="18" aria-hidden="true" />Use Mekal portrait</button>
                        </div>
                    </div>
                </div>

                <footer class="editor__foot">
                    <button class="btn btn--ghost btn--sm" type="button" @click="cancel">Cancel</button>
                    <button class="btn btn--primary btn--sm" type="button" :disabled="!original || busy" @click="confirm">Save portrait</button>
                </footer>
            </div>
        </div>
    </Teleport>
</template>

<style scoped>
.editor {
    position: fixed;
    inset: 0;
    z-index: 120;
    display: grid;
    place-items: center;
    padding: var(--space-4);
    background: rgb(5 6 8 / 0.82);
}

.editor__panel {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    width: min(800px, 100%);
    max-height: calc(100svh - 32px);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-md);
    background: var(--c-surface);
    outline: none;
}

.editor__head,
.editor__foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
}

.editor__head {
    border-bottom: 1px solid var(--c-line);
}

.editor__head h2 {
    font-size: 1rem;
    font-weight: 750;
}

.editor__foot {
    justify-content: flex-end;
    border-top: 1px solid var(--c-line);
}

.editor__close {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    flex: none;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.editor__close:hover {
    color: var(--c-text);
}

.editor__body {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--space-5);
    padding: var(--space-5);
    overflow-y: auto;
}

.editor__stage {
    position: relative;
    display: grid;
    justify-items: center;
    align-content: start;
    gap: var(--space-2);
    border-radius: var(--radius-md);
    touch-action: none;
}

.editor__stage :deep(.card) {
    --w: 260px;
}

.editor__stage.is-draggable {
    cursor: grab;
}

.editor__stage.is-draggable:active {
    cursor: grabbing;
}

.editor__stage.is-busy :deep(.card__portrait) {
    opacity: 0.5;
}

.editor__stage:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 4px;
}

.editor__drag-hint {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    color: var(--c-text-muted);
}

.editor__spinner {
    position: absolute;
    top: 38%;
    left: 50%;
    width: 30px;
    height: 30px;
    margin: -15px 0 0 -15px;
    border: 2px solid rgb(248 250 252 / 0.2);
    border-top-color: var(--c-accent);
    border-radius: 50%;
    animation: editor-spin 0.8s linear infinite;
}

@keyframes editor-spin {
    to {
        transform: rotate(360deg);
    }
}

.editor__side {
    display: grid;
    align-content: start;
    gap: var(--space-4);
    min-width: 0;
}

.editor__upload {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    min-height: 56px;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-md);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font: inherit;
    font-weight: 750;
    cursor: pointer;
}

.editor__versions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
}

.editor__versions button {
    min-height: 38px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.editor__versions button[aria-checked='true'] {
    background: var(--c-surface-raised);
    color: var(--c-text);
}

.editor__zoom {
    display: grid;
    gap: var(--space-2);
}

.editor__zoom label {
    display: flex;
    justify-content: space-between;
    font-size: var(--fs-small);
    font-weight: 650;
    color: var(--c-text-muted);
}

.editor__zoom label .num {
    color: var(--c-text);
}

.editor__zoom-row {
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr) 18px;
    align-items: center;
    gap: var(--space-2);
    color: var(--c-text-muted);
}

.editor__zoom input {
    width: 100%;
    min-height: 32px;
    accent-color: var(--c-accent);
}

.editor__notice {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-2) var(--space-3);
    font-size: var(--fs-small);
    font-weight: 600;
    color: var(--c-text);
}

.editor__notice:not(.is-status) {
    display: block;
}

.editor__notice.is-success {
    color: var(--fit-good);
}

.editor__notice.is-warning {
    color: var(--c-accent);
}

.editor__notice.is-error {
    color: var(--c-danger);
}

.editor__notice-spin {
    width: 14px;
    height: 14px;
    border: 2px solid rgb(248 250 252 / 0.2);
    border-top-color: var(--c-accent);
    border-radius: 50%;
    animation: editor-spin 0.8s linear infinite;
}

.editor__bar {
    grid-column: 1 / -1;
    display: block;
    height: 3px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--c-line);
}

.editor__bar span {
    display: block;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left;
}

.editor__tools {
    display: grid;
}

.editor__tool {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 44px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    text-align: left;
    cursor: pointer;
}

.editor__tool svg {
    flex: none;
    color: var(--c-text-muted);
}

.editor__tool:hover:not(:disabled) {
    background: var(--c-surface-raised);
}

.editor__tool:hover:not(:disabled) svg {
    color: var(--c-accent);
}

.editor__tool:disabled {
    color: var(--c-text-faint);
    cursor: default;
}

.editor__tool:disabled svg {
    color: var(--c-text-faint);
}

.editor__tool:focus-visible,
.editor__upload:focus-visible,
.editor__close:focus-visible,
.editor__versions button:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

:global(html.is-photo-editing) {
    overflow: hidden;
}

@media (max-width: 640px) {
    .editor {
        padding: 0;
        place-items: end stretch;
    }

    .editor__panel {
        width: 100%;
        max-height: 100svh;
        border-radius: 12px 12px 0 0;
    }

    .editor__body {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-4);
        padding: var(--space-4);
    }

    .editor__stage :deep(.card) {
        --w: min(200px, 56vw);
    }

    .editor__tools {
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    }
}

@media (prefers-reduced-motion: reduce) {
    .editor__spinner,
    .editor__notice-spin {
        animation-duration: 2s;
    }
}
</style>
