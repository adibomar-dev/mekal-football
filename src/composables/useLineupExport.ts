import { nextTick, ref, type Ref } from 'vue'
import { toBlob } from 'html-to-image'
import { site } from '@/config/site'

type ExportState = 'idle' | 'working' | 'done' | 'error'

const PIXEL_RATIO = 1.8
const FILE_NAME = 'my-mekal-xi.png'

const keepInExport = (node: HTMLElement) => !(node instanceof Element && node.hasAttribute('data-export-exclude'))

const IMAGE_TIMEOUT = 6000

const withTimeout = <T>(task: Promise<T>, ms: number) => Promise.race([task, new Promise<void>((resolve) => setTimeout(resolve, ms))])

const loadImage = (img: HTMLImageElement) => {
    img.loading = 'eager'
    return img.decode().catch(() => undefined)
}

const waitForImages = (node: HTMLElement) => withTimeout(Promise.all(Array.from(node.querySelectorAll('img')).map(loadImage)), IMAGE_TIMEOUT)

const download = (blob: Blob) => {
    const url = URL.createObjectURL(blob)
    const anchor = Object.assign(document.createElement('a'), { href: url, download: FILE_NAME })
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const canShareFile = (file: File) => window.matchMedia('(hover: none)').matches && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })

export const useLineupExport = (poster: Ref<{ el: HTMLElement | null } | null>, mounted: Ref<boolean>) => {
    const state = ref<ExportState>('idle')
    const message = ref<string | null>(null)
    let clearTimer: ReturnType<typeof setTimeout> | undefined

    const render = async () => {
        mounted.value = true
        await nextTick()
        await nextTick()
        const node = poster.value?.el
        if (!node) throw new Error('The lineup image is not ready yet.')
        await document.fonts.ready
        await waitForImages(node)
        await new Promise((resolve) => setTimeout(resolve, 60))
        const blob = await toBlob(node, { pixelRatio: PIXEL_RATIO, cacheBust: true, backgroundColor: '#090b0e', filter: keepInExport })
        if (!blob) throw new Error('The lineup image could not be created.')
        return blob
    }

    const share = async () => {
        if (state.value === 'working') return
        state.value = 'working'
        message.value = null
        try {
            const blob = await render()
            const file = new File([blob], FILE_NAME, { type: 'image/png' })
            if (canShareFile(file)) {
                await navigator.share({ files: [file], title: 'My Mekal XI', text: `That's my XI. What's yours? ${site.hashtag}` })
                message.value = 'Shared. Over to them.'
            } else {
                download(blob)
                message.value = 'Saved as my-mekal-xi.png.'
            }
            state.value = 'done'
        } catch (cause) {
            if (cause instanceof DOMException && cause.name === 'AbortError') {
                state.value = 'idle'
                return
            }
            state.value = 'error'
            message.value = "Couldn't create your XI image. Try again in a moment."
        } finally {
            mounted.value = false
            clearTimeout(clearTimer)
            clearTimer = setTimeout(() => (message.value = null), 4000)
        }
    }

    return { state, message, share, render }
}
