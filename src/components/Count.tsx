import { useEffect, useRef } from 'react'

const TIME = 900

/** Número que sube desde 0 hasta su valor al aparecer (escribe directo en la página, sin volver a armarla en cada cuadro) */
export default function Count({ to, format }: { to: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const write = useRef(format)
  write.current = format
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = write.current(to)
      return
    }
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const k = Math.min(1, Math.max(0, now - start) / TIME)
      el.textContent = write.current(k < 1 ? Math.floor(to * (1 - (1 - k) ** 3)) : to)
      if (k < 1) frame = requestAnimationFrame(tick)
    })
    // Si la pestaña está oculta no hay cuadros: el valor final queda igual
    const done = window.setTimeout(() => (el.textContent = write.current(to)), TIME + 200)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(done)
    }
  }, [to])
  return <span ref={ref}>{format(0)}</span>
}
