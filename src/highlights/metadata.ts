import type { AnimName, View } from './types.js'

export const ASSET_BASE = '/assets/mekal-xi/'

export interface CharacterRow {
    row: number
    anim: string
    view: View
    frames: number
    ms: number[]
    loop: boolean
    contact_frame: number | null
}

export interface CharacterMetadata {
    frameSize: [number, number]
    columns: number
    sheetSize: [number, number]
    pivot: [number, number]
    rows: CharacterRow[]
}

export interface StadiumMetadata {
    file: string
    size: [number, number]
    pitch: [number, number, number, number]
}

export interface AssetMetadata {
    characters: CharacterMetadata
    stadium: StadiumMetadata
    ball: { file: string; frameWidth: number; frameHeight: number; frames: number; ms: number }
    ballShadow: { file: string; frameWidth: number; frameHeight: number }
    layers: { shadow: string; body: string; boots: string; hair: string }
}

const getJson = async <T>(path: string) => {
    const response = await fetch(`${ASSET_BASE}${path}`)
    if (!response.ok) throw new Error(`Could not load ${path}`)
    return (await response.json()) as T
}

export const loadMetadata = async (): Promise<AssetMetadata> => {
    const [characters, props, stadium, manifest] = await Promise.all([
        getJson<{ frame_size: [number, number]; columns: number; sheet_size: [number, number]; pivot_feet: [number, number]; rows: CharacterRow[] }>('characters.json'),
        getJson<Record<string, { file: string; frame_w: number; frame_h: number; frames: number; ms: number }>>('props.json'),
        getJson<Record<string, { size: [number, number]; pitch_lines: [number, number, number, number] }>>('Pitch/Stadium_Info.json'),
        getJson<{ stadium: string; ball: string }>('manifest.json')
    ])
    const stadiumName = manifest.stadium.split('/').pop() ?? ''
    const stadiumInfo = stadium[stadiumName]
    const ball = Object.values(props).find((prop) => prop.file === manifest.ball)
    const shadow = props.Ball_Shadow
    if (!stadiumInfo || !ball || !shadow) throw new Error('Match assets are incomplete.')
    return {
        characters: { frameSize: characters.frame_size, columns: characters.columns, sheetSize: characters.sheet_size, pivot: characters.pivot_feet, rows: characters.rows },
        stadium: { file: manifest.stadium, size: stadiumInfo.size, pitch: stadiumInfo.pitch_lines },
        ball: { file: ball.file, frameWidth: ball.frame_w, frameHeight: ball.frame_h, frames: ball.frames, ms: ball.ms },
        ballShadow: { file: shadow.file, frameWidth: shadow.frame_w, frameHeight: shadow.frame_h },
        layers: {
            shadow: 'Characters/Extras/Male/Shadow.png',
            body: 'Characters/Body/Male/Body_Male_Medium.png',
            boots: 'Characters/Boots/Male/Boots_Black.png',
            hair: 'Characters/Hair/Male/Short/Short_Black.png'
        }
    }
}

export const rowFor = (metadata: CharacterMetadata, anim: AnimName, view: View) =>
    metadata.rows.find((row) => row.anim === anim && row.view === view) ?? metadata.rows.find((row) => row.anim === anim) ?? metadata.rows[0]!

export const durationOf = (row: CharacterRow) => row.ms.reduce((sum, ms) => sum + ms, 0) / 1000

export const contactDelay = (metadata: CharacterMetadata, anim: AnimName, view: View = 'right') => {
    const row = rowFor(metadata, anim, view)
    const frame = row.contact_frame ?? Math.floor(row.frames / 2)
    return row.ms.slice(0, frame).reduce((sum, ms) => sum + ms, 0) / 1000
}
