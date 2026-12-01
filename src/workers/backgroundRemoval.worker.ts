import { env, pipeline, RawImage } from '@huggingface/transformers'

type Segmenter = (image: RawImage) => Promise<RawImage>

const MODEL_ID = 'Xenova/modnet'

env.allowLocalModels = false

let segmenter: Promise<Segmenter> | null = null

const loadSegmenter = () => {
    segmenter ??= pipeline('background-removal', MODEL_ID, {
        dtype: 'q8',
        progress_callback: (event: { status: string; progress?: number; file?: string }) => {
            if (event.status === 'progress' && typeof event.progress === 'number') self.postMessage({ type: 'download', progress: event.progress })
        }
    }) as unknown as Promise<Segmenter>
    return segmenter
}

self.onmessage = async (event: MessageEvent<{ id: number; blob: Blob }>) => {
    const { id, blob } = event.data
    try {
        const run = await loadSegmenter()
        self.postMessage({ type: 'processing', id })
        const image = await RawImage.fromBlob(blob)
        const result = await run(image)
        const rgba = result.channels === 4 ? result : result.rgba()
        const pixels = new Uint8ClampedArray(rgba.data)
        self.postMessage({ type: 'done', id, width: rgba.width, height: rgba.height, pixels }, { transfer: [pixels.buffer] })
    } catch (cause) {
        segmenter = null
        self.postMessage({ type: 'error', id, message: cause instanceof Error ? cause.message : 'Background removal failed.' })
    }
}
