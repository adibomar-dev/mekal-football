import Phaser from 'phaser'
import { ASSET_BASE, type AssetMetadata } from '../metadata.js'
import { createCameraFollow } from '../cameraFollow.js'
import { PRESENTATION } from '../presentation.js'
import { PITCH } from '../view.js'
import type { CameraTarget } from '../camera.js'
import type { Point } from '../types.js'
import type { FrameSource, MatchRenderer, RendererScene } from './types.js'

type KitKey = 'home' | 'away' | 'homeKeeper' | 'awayKeeper'

interface PlayerView {
    sprite: Phaser.GameObjects.Sprite
    number: Phaser.GameObjects.Text
    name: Phaser.GameObjects.Text
}

const LABEL_DEPTH = 100000
const CAMERA = PRESENTATION.camera
const BADGES = PRESENTATION.traitBadges

export const createPhaserRenderer = (parent: HTMLElement, assets: AssetMetadata, scene: RendererScene, source: FrameSource): MatchRenderer => {
    const [pitchX0, pitchY0, pitchX1, pitchY1] = assets.stadium.pitch
    const pitch = scene.pitch ?? PITCH
    const scaleX = (pitchX1 - pitchX0) / pitch.length
    const scaleY = (pitchY1 - pitchY0) / pitch.width
    const [frameW, frameH] = assets.characters.frameSize
    const [sheetW, sheetH] = assets.characters.sheetSize
    const [pivotX, pivotY] = assets.characters.pivot
    const kitFiles: Record<KitKey, string> = { home: scene.home.kit, away: scene.away.kit, homeKeeper: scene.home.goalkeeperKit, awayKeeper: scene.away.goalkeeperKit }
    const toPixels = (point: Point) => ({ x: pitchX0 + point.x * scaleX, y: pitchY0 + point.y * scaleY })

    let resolveReady: () => void = () => undefined
    let rejectReady: (error: Error) => void = () => undefined
    const ready = new Promise<void>((resolve, reject) => {
        resolveReady = resolve
        rejectReady = reject
    })

    class HighlightScene extends Phaser.Scene {
        private views = new Map<string, PlayerView>()
        private ball!: Phaser.GameObjects.Sprite
        private ballShadow!: Phaser.GameObjects.Image
        private follow!: Phaser.GameObjects.Zone
        private zoomTarget = 0
        private badges = new Map<string, Phaser.GameObjects.Image>()

        constructor() {
            super('highlight')
        }

        preload() {
            this.load.setBaseURL(ASSET_BASE)
            this.load.on('loaderror', (file: { key: string }) => rejectReady(new Error(`Could not load ${file.key}`)))
            this.load.image('stadium', assets.stadium.file)
            this.load.image('layer-shadow', assets.layers.shadow)
            this.load.image('layer-body', assets.layers.body)
            this.load.image('layer-boots', assets.layers.boots)
            this.load.image('layer-hair', assets.layers.hair)
            ;(Object.keys(kitFiles) as KitKey[]).forEach((key) => this.load.image(`kit-${key}`, kitFiles[key]))
            this.load.spritesheet('ball', assets.ball.file, { frameWidth: assets.ball.frameWidth, frameHeight: assets.ball.frameHeight })
            this.load.image('ball-shadow', assets.ballShadow.file)
            Object.entries(scene.badgeIcons ?? {}).forEach(([id, url]) => this.load.image(`badge-${id}`, new URL(url, window.location.href).href))
        }

        // Flattens body, kit, boots and hair into one sheet per kit so each player is a single sprite.
        private composite(key: KitKey) {
            const texture = this.textures.createCanvas(`player-${key}`, sheetW, sheetH)
            if (!texture) return
            const context = texture.getContext()
            context.imageSmoothingEnabled = false
            ;['layer-shadow', 'layer-body', `kit-${key}`, 'layer-boots', 'layer-hair'].forEach((layer) => context.drawImage(this.textures.get(layer).getSourceImage() as CanvasImageSource, 0, 0))
            const columns = Math.floor(sheetW / frameW)
            const rows = Math.floor(sheetH / frameH)
            for (let index = 0; index < columns * rows; index += 1) texture.add(index, 0, (index % columns) * frameW, Math.floor(index / columns) * frameH, frameW, frameH)
            texture.refresh()
        }

        create() {
            this.add.image(0, 0, 'stadium').setOrigin(0, 0).setDepth(-1)
            ;(Object.keys(kitFiles) as KitKey[]).forEach((key) => this.composite(key))
            scene.players.forEach((player) => {
                const kit: KitKey = player.goalkeeper ? (player.side === 'home' ? 'homeKeeper' : 'awayKeeper') : player.side
                const sprite = this.add.sprite(0, 0, `player-${kit}`, 0).setOrigin(pivotX / frameW, pivotY / frameH)
                const label = { fontFamily: 'Archivo, system-ui, sans-serif', fontStyle: '800', color: '#ffffff', stroke: '#090b0e', strokeThickness: 3, resolution: 2 }
                const number = this.add.text(0, 0, String(player.number), { ...label, fontSize: '11px' }).setOrigin(0.5, 1).setDepth(LABEL_DEPTH)
                const name = this.add.text(0, 0, player.name, { ...label, fontSize: '10px', fontStyle: '700', color: player.side === 'home' ? '#f5a30b' : '#e2e8f0' }).setOrigin(0.5, 0).setDepth(LABEL_DEPTH).setVisible(false)
                this.views.set(player.id, { sprite, number, name })
            })
            this.ballShadow = this.add.image(0, 0, 'ball-shadow').setOrigin(0.5, 0.5)
            this.ball = this.add.sprite(0, 0, 'ball', 0).setOrigin(0.5, 1)
            this.follow = this.add.zone(this.scale.width / 2, this.scale.height / 2, 1, 1)
            const camera = this.cameras.main
            camera.setBounds(0, 0, assets.stadium.size[0], assets.stadium.size[1])
            camera.setRoundPixels(true)
            // The follow zone is already smoothed (cameraFollow), so Phaser tracks it exactly: one smoothing stage, no deadzone.
            camera.startFollow(this.follow, true, 1, 1)
            camera.setZoom(this.zoomFor('pitch'))
            camera.centerOn(assets.stadium.size[0] / 2, assets.stadium.size[1] / 2)
            this.scale.on('resize', () => this.applyZoom(this.zoomTarget ? 'keep' : 'pitch', true))
            resolveReady()
        }

        private zoomFor(kind: CameraTarget['zoom']) {
            const fit = Math.min(this.scale.width / (pitchX1 - pitchX0 + 220), this.scale.height / (pitchY1 - pitchY0 + 180))
            if (kind === 'pitch') return fit
            const follow = Math.min(CAMERA.followMax, Math.max(CAMERA.followMin, fit * CAMERA.followFactor))
            return kind === 'focus' ? Math.min(CAMERA.focusMax, follow * CAMERA.focusFactor) : follow
        }

        private lastKind: CameraTarget['zoom'] | null = null

        private applyZoom(kind: CameraTarget['zoom'] | 'keep', immediate = false) {
            const target = this.zoomFor(kind === 'keep' ? this.lastKind ?? 'pitch' : kind)
            if (!immediate && Math.abs(target - this.zoomTarget) < 0.01) return
            this.zoomTarget = target
            if (immediate) this.cameras.main.setZoom(target)
            else this.cameras.main.zoomTo(target, CAMERA.zoomMs, 'Sine.easeInOut', true)
        }

        private seen = new Set<string>()
        private readonly glide = createCameraFollow(CAMERA.follow)

        update(_time: number, delta: number) {
            const { frame, camera } = source(Math.min(0.1, delta / 1000))
            if (!frame) return
            this.seen.clear()
            frame.players.forEach((player) => {
                const view = this.views.get(player.id)
                if (!view) return
                this.seen.add(player.id)
                const at = toPixels(player)
                view.sprite.setVisible(true).setPosition(Math.round(at.x), Math.round(at.y)).setFrame(player.frame).setDepth(at.y)
                view.number.setVisible(true).setPosition(Math.round(at.x), Math.round(at.y - 37))
                view.name.setPosition(Math.round(at.x), Math.round(at.y + 3)).setVisible(player.featured || (frame.badges ?? []).some((badge) => badge.playerId === player.id))
            })
            this.views.forEach((view, id) => {
                if (this.seen.has(id)) return
                view.sprite.setVisible(false)
                view.number.setVisible(false)
                view.name.setVisible(false)
            })
            const active = new Set<string>()
            ;(frame.badges ?? []).forEach((badge) => {
                const key = `${badge.playerId}:${badge.playstyle}`
                const player = frame.players.find((candidate) => candidate.id === badge.playerId)
                if (!player || !this.textures.exists(`badge-${badge.playstyle}`)) return
                active.add(key)
                let image = this.badges.get(key)
                if (!image) {
                    image = this.add.image(0, 0, `badge-${badge.playstyle}`).setDepth(LABEL_DEPTH + 1)
                    this.badges.set(key, image)
                }
                // Same size on screen at every zoom; fade comes from playback time (stage), so skips never flash old icons.
                const size = BADGES.size / this.cameras.main.zoom
                const at = toPixels(player)
                image.setDisplaySize(size, size).setAlpha(badge.alpha).setPosition(Math.round(at.x), Math.round(at.y - BADGES.offset))
            })
            this.badges.forEach((image, key) => {
                if (active.has(key)) return
                image.destroy()
                this.badges.delete(key)
            })
            const ground = toPixels(frame.ball)
            const lift = frame.ball.height * scaleY
            this.ballShadow.setPosition(Math.round(ground.x), Math.round(ground.y)).setDepth(ground.y - 0.5).setAlpha(Math.max(0.25, 0.8 - frame.ball.height * 0.08))
            this.ball.setPosition(Math.round(ground.x), Math.round(ground.y - lift + 2)).setDepth(ground.y + 0.5).setFrame(Math.floor(Math.abs(frame.ball.spin)) % assets.ball.frames)
            const focus = toPixels(this.glide.update(camera.center, camera.zoom, Math.min(0.1, delta / 1000)))
            this.follow.setPosition(focus.x, focus.y)
            if (camera.zoom !== this.lastKind) {
                this.lastKind = camera.zoom
                this.applyZoom(camera.zoom)
            }
        }
    }

    const game = new Phaser.Game({
        type: Phaser.AUTO,
        parent,
        backgroundColor: '#090b0e',
        pixelArt: true,
        roundPixels: true,
        antialias: false,
        scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth || 960, height: parent.clientHeight || 540 },
        audio: { noAudio: true },
        banner: false,
        scene: HighlightScene
    })

    return {
        ready,
        destroy: () => game.destroy(true)
    }
}
