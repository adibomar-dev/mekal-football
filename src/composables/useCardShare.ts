import { ref } from 'vue'
import { toBlob } from 'html-to-image'
import type { Player } from '../types/player.ts'
import { site } from '../config/site.ts'

type ShareState = 'idle' | 'working' | 'done' | 'error'

const PIXEL_RATIO = 3

export const playerLink = (player: Pick<Player, 'slug'>) => `${window.location.origin}/players/${player.slug}`

const fileName = (player: Pick<Player, 'slug'>) => `mekal-${player.slug}-card.png`

const keepInExport = (node: HTMLElement) => !(node instanceof Element && node.hasAttribute('data-export-exclude'))

const renderCard = async (node: HTMLElement) => {
  await document.fonts.ready
  const blob = await toBlob(node, { pixelRatio: PIXEL_RATIO, cacheBust: true, backgroundColor: 'transparent', filter: keepInExport })
  if (!blob) throw new Error('Card could not be rendered.')
  return blob
}

const triggerDownload = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob)
  const anchor = Object.assign(document.createElement('a'), { href: url, download: name })
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches

export const useCardShare = () => {
  const state = ref<ShareState>('idle')
  const message = ref('')

  const settle = (next: ShareState, text: string) => {
    state.value = next
    message.value = text
    setTimeout(() => {
      if (state.value === next) state.value = 'idle'
    }, 2400)
  }

  const run = async (task: () => Promise<string>) => {
    state.value = 'working'
    try {
      settle('done', await task())
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return void (state.value = 'idle')
      settle('error', cause instanceof Error ? cause.message : 'Something went wrong.')
    }
  }

  const downloadCard = (node: HTMLElement | null, player: Player) =>
    run(async () => {
      if (!node) throw new Error('Card is not ready yet.')
      triggerDownload(await renderCard(node), fileName(player))
      return 'Card saved'
    })

  const shareCard = (node: HTMLElement | null, player: Player, { link = true } = {}) =>
    run(async () => {
      if (!node) throw new Error('Card is not ready yet.')
      const blob = await renderCard(node)
      const file = new File([blob], fileName(player), { type: 'image/png' })
      const payload = { title: `${player.name} · ${site.shortName}`, text: `${player.overall} ${player.position} — ${player.name}. ${site.hashtag}`, ...(link ? { url: playerLink(player) } : {}) }
      if (isTouchDevice() && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ ...payload, files: [file] })
        return 'Shared'
      }
      if (isTouchDevice() && navigator.share && link) {
        await navigator.share(payload)
        return 'Shared'
      }
      triggerDownload(blob, fileName(player))
      return 'Card saved'
    })

  const copyLink = (player: Player) =>
    run(async () => {
      await navigator.clipboard.writeText(playerLink(player))
      return 'Link copied'
    })

  const shareProfile = (player: Player) =>
    run(async () => {
      if (isTouchDevice() && navigator.share) {
        await navigator.share({ title: `${player.name} · ${site.shortName}`, url: playerLink(player) })
        return 'Shared'
      }
      await navigator.clipboard.writeText(playerLink(player))
      return 'Link copied'
    })

  const canNativeShare = () => typeof navigator !== 'undefined' && Boolean(navigator.share) && isTouchDevice()

  return { state, message, downloadCard, shareCard, shareProfile, copyLink, canNativeShare }
}
