/**
 * Shared portrait composition for collectible cards.
 *
 * Every card renders its avatar the same way: the image is scaled to PORTRAIT_ZOOM times the height of the
 * portrait box, anchored to the top and centred horizontally. With an uploaded 4:5 photo that means only a
 * window of the image is ever visible. The photo editor composes uploads against that window, so what the
 * player positions in the editor is exactly what every card shows.
 *
 * All rectangles here are normalised (0–1) against the saved portrait image (PORTRAIT_OUTPUT).
 */

export type CardPortraitVariant = 'full' | 'mini'

export interface NormalizedRect {
    x: number
    y: number
    width: number
    height: number
}

export interface PortraitPlacement {
    /** 1 = the photo just covers the card window. */
    zoom: number
    /** Offset of the photo centre from the window centre, as a fraction of the window size. */
    x: number
    y: number
}

/** Size of the portrait image the editor saves (4:5). The server keeps the ratio when it resizes. */
export const PORTRAIT_OUTPUT = { width: 960, height: 1200 }

/** Card geometry in card units, matching CARD_VIEWBOX (360 × 540). */
const CARD_SIZE = { width: 360, height: 540 }

/** Portrait box insets (fractions of the card) and the zoom the card applies to every avatar. */
export const CARD_PORTRAIT = {
    zoom: 1.85,
    boxes: {
        full: { top: 0.13, right: 0.05, bottom: 0.305, left: 0.13 },
        mini: { top: 0.14, right: 0.04, bottom: 0.22, left: 0.16 }
    }
} as const

export const PORTRAIT_ZOOM_RANGE = { min: 1, max: 3 }

export const DEFAULT_PLACEMENT: PortraitPlacement = { zoom: 1, x: 0, y: 0 }

/** The part of a saved portrait that a card variant actually shows. */
export const cardWindow = (variant: CardPortraitVariant = 'full'): NormalizedRect => {
    const box = CARD_PORTRAIT.boxes[variant]
    const boxWidth = (1 - box.left - box.right) * CARD_SIZE.width
    const boxHeight = (1 - box.top - box.bottom) * CARD_SIZE.height
    const imageHeight = boxHeight * CARD_PORTRAIT.zoom
    const imageWidth = imageHeight * (PORTRAIT_OUTPUT.width / PORTRAIT_OUTPUT.height)
    const width = Math.min(1, boxWidth / imageWidth)
    const height = Math.min(1, 1 / CARD_PORTRAIT.zoom)
    return { x: (1 - width) / 2, y: 0, width, height }
}

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value))

/** Size of the photo, in output pixels, when it covers the window at the given zoom. */
const coverSize = (image: { width: number; height: number }, window: NormalizedRect, zoom: number) => {
    const windowWidth = window.width * PORTRAIT_OUTPUT.width
    const windowHeight = window.height * PORTRAIT_OUTPUT.height
    const scale = Math.max(windowWidth / image.width, windowHeight / image.height) * zoom
    return { width: image.width * scale, height: image.height * scale, windowWidth, windowHeight }
}

/** Keeps the zoom in range and the photo covering the whole card window. */
export const clampPlacement = (image: { width: number; height: number }, placement: PortraitPlacement, window: NormalizedRect = cardWindow()): PortraitPlacement => {
    const zoom = Math.min(PORTRAIT_ZOOM_RANGE.max, Math.max(PORTRAIT_ZOOM_RANGE.min, placement.zoom))
    const size = coverSize(image, window, zoom)
    const limitX = Math.max(0, (size.width - size.windowWidth) / 2 / size.windowWidth)
    const limitY = Math.max(0, (size.height - size.windowHeight) / 2 / size.windowHeight)
    return { zoom, x: clamp(placement.x, limitX), y: clamp(placement.y, limitY) }
}

/** Where the photo sits inside the saved portrait, normalised to PORTRAIT_OUTPUT. */
export const placePortrait = (image: { width: number; height: number }, placement: PortraitPlacement, window: NormalizedRect = cardWindow()): NormalizedRect => {
    const size = coverSize(image, window, placement.zoom)
    const centreX = (window.x + window.width / 2) * PORTRAIT_OUTPUT.width + placement.x * size.windowWidth
    const centreY = (window.y + window.height / 2) * PORTRAIT_OUTPUT.height + placement.y * size.windowHeight
    return {
        x: (centreX - size.width / 2) / PORTRAIT_OUTPUT.width,
        y: (centreY - size.height / 2) / PORTRAIT_OUTPUT.height,
        width: size.width / PORTRAIT_OUTPUT.width,
        height: size.height / PORTRAIT_OUTPUT.height
    }
}
