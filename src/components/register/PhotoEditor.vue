<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { PHOTO_RULES } from '@/config/playerBuild'
import { encodeFinal, optimizePhoto, PHOTO_CLIENT, readImage, removeBackground } from '@/utils/photoProcessing'

const emit = defineEmits<{ confirm: [photo: Blob | null] }>()

const OUTPUT = { width: 960, height: 1200 }
const ACCEPT = PHOTO_CLIENT.acceptedTypes.join(',')
const RAW_LIMIT_MB = 25
const NUDGE = 24

type Source = { blob: Blob; url: string; image: HTMLImageElement; transparent: boolean }
type View = 'original' | 'cutout'
type Snapshot = { original: Source; cutout: Source | null; view: View; zoom: number; offset: { x: number; y: number } }
type Status = { kind: 'idle' } | { kind: 'reading' } | { kind: 'preparing'; almost: boolean } | { kind: 'downloading'; progress: number } | { kind: 'processing' } | { kind: 'saving' }

const open = ref(false)
const input = ref<HTMLInputElement | null>(null)
const frame = ref<HTMLElement | null>(null)
const dialog = ref<HTMLElement | null>(null)
const original = shallowRef<Source | null>(null)
const cutout = shallowRef<Source | null>(null)
const view = ref<View>('original')
const zoom = ref(1)
const offset = ref({ x: 0, y: 0 })
const status = ref<Status>({ kind: 'idle' })
const error = ref<string | null>(null)
const warning = ref<string | null>(null)
let committed: Snapshot | null = null
let generation = 0
let drag: { x: number; y: number; start: { x: number; y: number } } | null = null

const active = computed(() => (view.value === 'cutout' && cutout.value ? cutout.value : original.value))
const busy = computed(() => status.value.kind !== 'idle')
const removing = computed(() => ['preparing', 'downloading', 'processing'].includes(status.value.kind))

const statusText = computed(() => {
    const current = status.value
    if (current.kind === 'reading') return 'Getting your photo ready…'
    if (current.kind === 'preparing') return current.almost ? 'Almost ready…' : 'Setting up background removal…'
    if (current.kind === 'downloading') return `Downloading the background tool (first time only), ${current.progress}%`
    if (current.kind === 'processing') return 'Removing the background…'
    if (current.kind === 'saving') return 'Saving your photo…'
    return null
})

const makeSource = async (blob: Blob, transparent: boolean): Promise<Source> => ({ blob, url: URL.createObjectURL(blob), image: await readImage(blob), transparent })

const isKept = (source: Source | null) => Boolean(source && committed && (committed.original === source || committed.cutout === source))

const release = (source: Source | null) => {
    if (source && !isKept(source)) URL.revokeObjectURL(source.url)
}

const cover = () => {
    const image = active.value?.image
    if (!image) return { width: 0, height: 0 }
    const scale = Math.max(OUTPUT.width / image.naturalWidth, OUTPUT.height / image.naturalHeight) * zoom.value
    return { width: image.naturalWidth * scale, height: image.naturalHeight * scale }
}

const clampOffset = () => {
    const { width, height } = cover()
    const maxX = Math.max(0, (width - OUTPUT.width) / 2)
    const maxY = Math.max(0, (height - OUTPUT.height) / 2)
    offset.value = { x: Math.min(maxX, Math.max(-maxX, offset.value.x)), y: Math.min(maxY, Math.max(-maxY, offset.value.y)) }
}

const imageStyle = computed(() => {
    const { width, height } = cover()
    return {
        width: `${(width / OUTPUT.width) * 100}%`,
        height: `${(height / OUTPUT.height) * 100}%`,
        transform: `translate(calc(-50% + ${(offset.value.x / OUTPUT.width) * 100}cqw), calc(-50% + ${(offset.value.y / OUTPUT.height) * 100}cqh))`
    }
})

const resetFrame = () => {
    zoom.value = 1
    offset.value = { x: 0, y: 0 }
}

const clearMessages = () => {
    error.value = null
    warning.value = null
}

const show = async () => {
    open.value = true
    await nextTick()
    dialog.value?.focus()
}

const choose = () => input.value?.click()

const load = async (file: File) => {
    clearMessages()
    if (!(PHOTO_CLIENT.acceptedTypes as readonly string[]).includes(file.type)) return void (error.value = 'Use a JPEG, PNG or WebP photo.')
    if (file.size > RAW_LIMIT_MB * 1024 * 1024) return void (error.value = `That photo is over ${RAW_LIMIT_MB} MB. Try a smaller one.`)
    const ticket = ++generation
    status.value = { kind: 'reading' }
    try {
        const source = await makeSource(await optimizePhoto(file), file.type === 'image/png')
        if (ticket !== generation) return release(source)
        if (source.image.naturalWidth < PHOTO_RULES.minWidth || source.image.naturalHeight < PHOTO_RULES.minHeight) {
            release(source)
            error.value = 'That photo is too small. Use one at least 300 × 300 pixels.'
            return
        }
        release(original.value)
        release(cutout.value)
        original.value = source
        cutout.value = null
        view.value = 'original'
        resetFrame()
    } catch {
        if (ticket === generation) error.value = 'That photo could not be opened. Try a different one.'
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
    clearMessages()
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
            warning.value = "We couldn't find a person in this photo. Try one where you're clearly visible, or keep the original."
            return
        }
        release(cutout.value)
        cutout.value = result
        view.value = 'cutout'
        clampOffset()
        if (share > 0.96) warning.value = "The background couldn't be separated cleanly. Check the preview, or go back to the original."
    } catch (cause) {
        if (ticket === generation) error.value = cause instanceof Error ? cause.message : 'Background removal failed. You can still use the original photo.'
    } finally {
        if (ticket === generation) status.value = { kind: 'idle' }
    }
}

const stopRemoval = () => {
    generation += 1
    status.value = { kind: 'idle' }
    restoreOriginal()
}

const restoreOriginal = () => {
    view.value = 'original'
    warning.value = null
    clampOffset()
}

const render = async () => {
    const source = active.value
    if (!source) return null
    const canvas = document.createElement('canvas')
    canvas.width = OUTPUT.width
    canvas.height = OUTPUT.height
    const context = canvas.getContext('2d')
    if (!context) return null
    const { width, height } = cover()
    context.drawImage(source.image, (OUTPUT.width - width) / 2 + offset.value.x, (OUTPUT.height - height) / 2 + offset.value.y, width, height)
    return encodeFinal(canvas, source.transparent)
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
    if (!blob) return void (error.value = 'That photo is still too large after compression. Try a different one.')
    const previous = committed
    committed = { original: original.value, cutout: cutout.value, view: view.value, zoom: zoom.value, offset: { ...offset.value } }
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
    clearMessages()
    release(original.value)
    release(cutout.value)
    original.value = committed?.original ?? null
    cutout.value = committed?.cutout ?? null
    view.value = committed?.view ?? 'original'
    zoom.value = committed?.zoom ?? 1
    offset.value = { ...(committed?.offset ?? { x: 0, y: 0 }) }
    close()
}

const useDefault = () => {
    generation += 1
    status.value = { kind: 'idle' }
    clearMessages()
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

const scaleFactor = () => (frame.value ? OUTPUT.width / frame.value.clientWidth : 1)

const onPointerDown = (event: PointerEvent) => {
    if (!active.value || busy.value) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    drag = { x: event.clientX, y: event.clientY, start: { ...offset.value } }
}

const onPointerMove = (event: PointerEvent) => {
    if (!drag) return
    const factor = scaleFactor()
    offset.value = { x: drag.start.x + (event.clientX - drag.x) * factor, y: drag.start.y + (event.clientY - drag.y) * factor }
    clampOffset()
}

const onPointerUp = () => {
    drag = null
}

const nudge = (dx: number, dy: number) => {
    offset.value = { x: offset.value.x + dx, y: offset.value.y + dy }
    clampOffset()
}

watch(zoom, clampOffset)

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
                    <h2 id="editor-title">Edit photo</h2>
                    <button class="editor__close" type="button" aria-label="Cancel and close" @click="cancel">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                </header>

                <div class="editor__body">
                    <div
                        ref="frame"
                        class="editor__frame"
                        :class="{ 'is-empty': !active, 'is-transparent': active?.transparent, 'is-busy': busy }"
                        :tabindex="active ? 0 : -1"
                        :aria-label="active ? 'Photo position. Drag, or use the arrow keys, to reposition.' : undefined"
                        @pointerdown="onPointerDown"
                        @pointermove="onPointerMove"
                        @pointerup="onPointerUp"
                        @pointercancel="onPointerUp"
                        @keydown.left.prevent="nudge(NUDGE, 0)"
                        @keydown.right.prevent="nudge(-NUDGE, 0)"
                        @keydown.up.prevent="nudge(0, NUDGE)"
                        @keydown.down.prevent="nudge(0, -NUDGE)"
                    >
                        <img v-if="active" class="editor__image" :src="active.url" :alt="view === 'cutout' ? 'Photo with background removed' : 'Your photo'" draggable="false" :style="imageStyle" />
                        <button v-else class="editor__empty" type="button" :disabled="busy" @click="choose">Choose a photo</button>
                        <span v-if="busy" class="editor__spinner" aria-hidden="true" />
                    </div>

                    <div class="editor__side">
                        <div v-if="cutout" class="editor__views" role="radiogroup" aria-label="Photo version">
                            <button type="button" role="radio" :aria-checked="view === 'original'" :disabled="busy" @click="restoreOriginal">Original</button>
                            <button type="button" role="radio" :aria-checked="view === 'cutout'" :disabled="busy" @click="view = 'cutout'">Background removed</button>
                        </div>

                        <label v-if="active" class="editor__zoom">
                            <span>Zoom</span>
                            <input v-model.number="zoom" type="range" min="1" max="3" step="0.01" :disabled="busy" />
                            <button class="editor__link" type="button" :disabled="busy || (zoom === 1 && !offset.x && !offset.y)" @click="resetFrame">Reset</button>
                        </label>

                        <p v-if="statusText" class="editor__status" role="status" aria-live="polite">
                            {{ statusText }}
                            <span v-if="status.kind === 'downloading'" class="editor__bar" aria-hidden="true"><span :style="{ transform: `scaleX(${status.progress / 100})` }" /></span>
                        </p>
                        <p v-else-if="error" class="editor__error" role="alert">{{ error }}</p>
                        <p v-else-if="warning" class="editor__warning" role="status">{{ warning }}</p>
                        <p v-else class="editor__tip">{{ active ? 'Drag to position yourself in the frame. Waist up looks best.' : 'Waist up, facing the camera, good light.' }}</p>

                        <div class="editor__tools">
                            <button v-if="original && !cutout" class="editor__tool" type="button" :disabled="busy" @click="startRemoval">Remove background</button>
                            <button v-if="removing" class="editor__tool" type="button" @click="stopRemoval">Stop</button>
                            <button class="editor__tool" type="button" :disabled="busy" @click="choose">{{ original ? 'Replace photo' : 'Choose photo' }}</button>
                            <button class="editor__tool" type="button" :disabled="busy" @click="useDefault">Use default portrait</button>
                        </div>
                        <p v-if="original && !cutout && !removing" class="editor__note">Background removal runs on your device. Your photo is only uploaded when you submit.</p>
                    </div>
                </div>

                <footer class="editor__foot">
                    <button class="btn btn--ghost btn--sm" type="button" @click="cancel">Cancel</button>
                    <button class="btn btn--primary btn--sm" type="button" :disabled="!original || busy" @click="confirm">Use this photo</button>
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
    width: min(760px, 100%);
    max-height: calc(100svh - 32px);
    border: 1px solid var(--c-line);
    border-radius: 10px;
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

.editor__foot {
    justify-content: flex-end;
    border-top: 1px solid var(--c-line);
}

.editor__head h2 {
    font-size: 1rem;
    font-weight: 700;
}

.editor__close {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
}

.editor__close:hover {
    color: var(--c-text);
}

.editor__close svg {
    width: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
}

.editor__body {
    display: grid;
    grid-template-columns: minmax(0, 260px) minmax(0, 1fr);
    gap: var(--space-5);
    padding: var(--space-4);
    overflow-y: auto;
}

.editor__frame {
    position: relative;
    aspect-ratio: 4 / 5;
    overflow: hidden;
    border-radius: 8px;
    background: var(--c-canvas);
    container-type: size;
    cursor: grab;
    touch-action: none;
}

.editor__frame.is-transparent {
    background: repeating-conic-gradient(#1a1f27 0 25%, #12161d 0 50%) 0 0 / 16px 16px;
}

.editor__frame.is-empty {
    cursor: default;
}

.editor__frame:focus-visible {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
}

.editor__frame.is-busy .editor__image {
    opacity: 0.45;
}

.editor__image {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: none;
    user-select: none;
    pointer-events: none;
}

.editor__empty {
    position: absolute;
    inset: 0;
    border: 1px dashed var(--c-line-strong);
    border-radius: 8px;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.editor__spinner {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 28px;
    height: 28px;
    margin: -14px 0 0 -14px;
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
    gap: var(--space-3);
    min-width: 0;
}

.editor__views {
    display: flex;
    gap: var(--space-4);
    border-bottom: 1px solid var(--c-line);
}

.editor__views button {
    min-height: 36px;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.editor__views button[aria-checked='true'] {
    border-bottom-color: var(--c-accent);
    color: var(--c-text);
}

.editor__zoom {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.editor__zoom input {
    accent-color: var(--c-accent);
}

.editor__status,
.editor__tip,
.editor__note,
.editor__error,
.editor__warning {
    display: grid;
    gap: var(--space-2);
    font-size: var(--fs-small);
    color: var(--c-text-muted);
}

.editor__note {
    font-size: 0.75rem;
    color: var(--c-text-faint);
}

.editor__error {
    color: var(--c-danger);
}

.editor__warning {
    color: var(--c-accent);
}

.editor__bar {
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
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
}

.editor__tool,
.editor__link {
    min-height: 36px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-small);
    font-weight: 650;
    cursor: pointer;
}

.editor__tool:hover:not(:disabled),
.editor__link:hover:not(:disabled) {
    color: var(--c-accent);
}

.editor__tool:disabled,
.editor__link:disabled {
    color: var(--c-text-faint);
    cursor: default;
}

.editor__tool:focus-visible,
.editor__link:focus-visible,
.editor__views button:focus-visible {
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
    }

    .editor__frame {
        width: min(100%, 240px);
        justify-self: center;
    }
}

@media (prefers-reduced-motion: reduce) {
    .editor__spinner {
        animation-duration: 2s;
    }
}
</style>
