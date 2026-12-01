import type { MatchRecord } from './history.js'

const W = 1080
const H = 1350

const loadImage = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
        const image = new Image()
        image.crossOrigin = 'anonymous'
        image.onload = () => resolve(image)
        image.onerror = () => resolve(null)
        image.src = src
    })

const scorers = (record: MatchRecord, side: 'home' | 'away') =>
    record.events.filter((event) => event.type === 'goal' && event.side === side).map((event) => `${record.roster.find((entry) => entry.id === event.playerId)?.name ?? 'Unknown'} ${event.clock}`)

export const shareCaption = (record: MatchRecord) => {
    const potm = record.playerOfTheMatch ? ` Player of the Match: ${record.playerOfTheMatch.name} (${record.playerOfTheMatch.rating.toFixed(1)}).` : ''
    return `Mekal FC ${record.score.home}–${record.score.away} ${record.opponent.name} in Mekal XI.${potm} Simulated match. #MekalTerusKekal`
}

// Draws the result card directly on a canvas, so nothing from the page or other origins is captured.
export const renderShareCard = async (record: MatchRecord, crestUrl: string) => {
    await document.fonts?.ready
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Your browser cannot create images.')
    const font = (weight: number, size: number) => `${weight} ${size}px 'Archivo Variable', Archivo, system-ui, sans-serif`
    ctx.fillStyle = '#090b0e'
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = '#12161d'
    ctx.fillRect(0, 0, W, 210)
    ctx.fillStyle = '#f5a30b'
    ctx.fillRect(0, 206, W, 4)

    const crest = await loadImage(crestUrl)
    if (crest) ctx.drawImage(crest, 72, 52, 104, 109)
    ctx.fillStyle = '#f8fafc'
    ctx.font = font(850, 58)
    ctx.fillText('MEKAL XI', 200, 112)
    ctx.fillStyle = '#94a3b8'
    ctx.font = font(600, 28)
    ctx.fillText(`Simulated match · ${new Date(record.date).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}`, 200, 156)

    ctx.textAlign = 'center'
    ctx.fillStyle = '#94a3b8'
    ctx.font = font(700, 30)
    ctx.fillText('FULL-TIME', W / 2, 330)
    ctx.fillStyle = '#f8fafc'
    ctx.font = font(900, 220)
    ctx.fillText(`${record.score.home}–${record.score.away}`, W / 2, 560)

    const badge = (x: number, label: string, colour: string) => {
        ctx.fillStyle = colour
        ctx.beginPath()
        ctx.arc(x, 700, 62, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#090b0e'
        ctx.font = font(850, 34)
        ctx.fillText(label, x, 712)
    }
    if (crest) ctx.drawImage(crest, 230 - 60, 700 - 63, 120, 126)
    else badge(230, 'MEK', '#f5a30b')
    badge(W - 230, record.opponent.short, record.opponent.colour)
    ctx.fillStyle = '#f8fafc'
    ctx.font = font(750, 34)
    ctx.fillText('Mekal FC', 230, 810)
    ctx.fillText(record.opponent.name, W - 230, 810)

    ctx.font = font(500, 26)
    ctx.fillStyle = '#cbd5e1'
    scorers(record, 'home').slice(0, 5).forEach((line, index) => ctx.fillText(line, 230, 860 + index * 36))
    scorers(record, 'away').slice(0, 5).forEach((line, index) => ctx.fillText(line, W - 230, 860 + index * 36))

    if (record.playerOfTheMatch) {
        ctx.fillStyle = '#12161d'
        ctx.fillRect(72, 1100, W - 144, 140)
        ctx.textAlign = 'left'
        ctx.fillStyle = '#f5a30b'
        ctx.font = font(700, 26)
        ctx.fillText('PLAYER OF THE MATCH', 112, 1152)
        ctx.fillStyle = '#f8fafc'
        ctx.font = font(800, 44)
        ctx.fillText(record.playerOfTheMatch.name, 112, 1206)
        ctx.textAlign = 'right'
        ctx.fillStyle = '#f5a30b'
        ctx.font = font(900, 72)
        ctx.fillText(record.playerOfTheMatch.rating.toFixed(1), W - 112, 1200)
    }
    ctx.textAlign = 'center'
    ctx.fillStyle = '#5b6678'
    ctx.font = font(500, 22)
    ctx.fillText(`Simulated in Mekal XI · seed ${record.seed} · not a real result`, W / 2, H - 50)

    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be created.'))), 'image/png'))
}
