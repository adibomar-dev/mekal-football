import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

export const useParallax = (target: Ref<HTMLElement | null>) => {
  const enabled = ref(false)
  let frame = 0

  const write = (x: number, y: number) => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      target.value?.style.setProperty('--px', x.toFixed(3))
      target.value?.style.setProperty('--py', y.toFixed(3))
    })
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!enabled.value || event.pointerType !== 'mouse' || !target.value) return
    const rect = target.value.getBoundingClientRect()
    write(((event.clientX - rect.left) / rect.width) * 2 - 1, ((event.clientY - rect.top) / rect.height) * 2 - 1)
  }

  const reset = () => write(0, 0)

  onMounted(() => {
    enabled.value = !window.matchMedia('(prefers-reduced-motion: reduce)').matches && window.matchMedia('(hover: hover)').matches
  })

  onBeforeUnmount(() => cancelAnimationFrame(frame))

  return { enabled, onPointerMove, reset }
}
