export const CARD_VIEWBOX = { width: 360, height: 540 }

export const CARD_PATH = [
    'M0 74',
    'Q0 60 13 57',
    'C62 46 106 31 132 21',
    'C140 12 150 9 155 18',
    'C161 27 172 15 180 3',
    'C188 15 199 27 205 18',
    'C210 9 220 12 228 21',
    'C254 31 298 46 347 57',
    'Q360 60 360 74',
    'L360 446',
    'C360 470 331 482 291 494',
    'C241 508 205 516 180 538',
    'C155 516 119 508 69 494',
    'C29 482 0 470 0 446',
    'Z'
].join(' ')

const FRAME_STROKE = 7

const encode = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`

const svgDocument = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_VIEWBOX.width} ${CARD_VIEWBOX.height}" preserveAspectRatio="none">${body}</svg>`

export const CARD_FRAME_MASK = encode(svgDocument(`<path d="${CARD_PATH}" fill="none" stroke="#000" stroke-width="${FRAME_STROKE}"/>`))

export const CARD_FILL_MASK = encode(svgDocument(`<path d="${CARD_PATH}" fill="#000"/>`))

export const CARD_INNER_TRANSFORM = 'translate(180 270) scale(0.935 0.955) translate(-180 -270)'

export const CARD_FRAME_STROKE = FRAME_STROKE

export const CARD_CLIP_TRANSFORM = `scale(${1 / CARD_VIEWBOX.width} ${1 / CARD_VIEWBOX.height})`
