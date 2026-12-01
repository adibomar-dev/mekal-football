import compressionLib from 'browser-image-compression/dist/browser-image-compression.js?url'

export const PHOTO_CLIENT = {
    maxDimension: 1600,
    targetMB: 1,
    quality: 0.85,
    finalQuality: 0.9,
    maxUploadBytes: 2.8 * 1024 * 1024,
    acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'] as const
}

export type CutoutProgress = { stage: 'download'; progress: number } | { stage: 'processing' }

const loadImage = (blob: Blob) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const url = URL.createObjectURL(blob)
        const image = new Image()
        image.onload = () => {
            URL.revokeObjectURL(url)
            resolve(image)
        }
        image.onerror = () => {
            URL.revokeObjectURL(url)
            reject(new Error('That file could not be read as an image.'))
        }
        image.src = url
    })

export const readImage = loadImage

export const optimizePhoto = async (file: File) => {
    const image = await loadImage(file)
    const alreadySmall = file.size <= PHOTO_CLIENT.targetMB * 1024 * 1024 && Math.max(image.naturalWidth, image.naturalHeight) <= PHOTO_CLIENT.maxDimension
    if (alreadySmall) return file
    const { default: imageCompression } = await import('browser-image-compression')
    try {
        return await imageCompression(file, {
            maxSizeMB: PHOTO_CLIENT.targetMB,
            maxWidthOrHeight: PHOTO_CLIENT.maxDimension,
            initialQuality: PHOTO_CLIENT.quality,
            useWebWorker: true,
            libURL: new URL(compressionLib, window.location.href).href,
            fileType: file.type === 'image/png' ? 'image/png' : file.type,
            preserveExif: false
        })
    } catch {
        return file
    }
}

let worker: Worker | null = null
let nextId = 0

export const removeBackground = (blob: Blob, onProgress: (progress: CutoutProgress) => void) =>
    new Promise<Blob>((resolve, reject) => {
        if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
            reject(new Error('Your browser cannot remove backgrounds. You can still use the original photo.'))
            return
        }
        worker ??= new Worker(new URL('../workers/backgroundRemoval.worker.ts', import.meta.url), { type: 'module' })
        const id = ++nextId
        const current = worker
        const cleanup = () => {
            current.removeEventListener('message', onMessage)
            current.removeEventListener('error', onError)
        }
        const onError = () => {
            cleanup()
            worker?.terminate()
            worker = null
            reject(new Error('Background removal stopped. Your device may be low on memory. You can still use the original photo.'))
        }
        const onMessage = async (event: MessageEvent) => {
            const data = event.data as { type: string; id?: number; progress?: number; width?: number; height?: number; pixels?: Uint8ClampedArray<ArrayBuffer>; message?: string }
            if (data.type === 'download') return onProgress({ stage: 'download', progress: data.progress ?? 0 })
            if (data.id !== id) return
            if (data.type === 'processing') return onProgress({ stage: 'processing' })
            cleanup()
            if (data.type === 'error' || !data.pixels || !data.width || !data.height) {
                reject(new Error('We could not remove the background from this photo. You can still use the original.'))
                return
            }
            const canvas = document.createElement('canvas')
            canvas.width = data.width
            canvas.height = data.height
            canvas.getContext('2d')?.putImageData(new ImageData(data.pixels, data.width, data.height), 0, 0)
            canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('Could not create the cutout.'))), 'image/png')
        }
        current.addEventListener('message', onMessage)
        current.addEventListener('error', onError)
        current.postMessage({ id, blob })
    })

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

export const encodeFinal = async (canvas: HTMLCanvasElement, transparent: boolean) => {
    for (const quality of [PHOTO_CLIENT.finalQuality, 0.8, 0.7]) {
        const webp = await toBlob(canvas, 'image/webp', quality)
        const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, transparent ? 'image/png' : 'image/jpeg', quality)
        if (blob && blob.size <= PHOTO_CLIENT.maxUploadBytes) return blob
    }
    return null
}
