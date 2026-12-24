import { useEffect, useLayoutEffect, useRef } from 'react'
import { isCalm } from '../lib/settingsStore'

const TIME = 900

/** Número que sube desde 0 hasta su valor al aparecer (escribe directo en la página, sin volver a armarla en cada cuadro) */
export default function Count({ to, format }: { to: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const write = useRef(format)
  write.current = format
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (isCalm()) {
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

/** Número que cuenta desde lo que mostraba hasta su valor nuevo. `from`: desde dónde arranca al aparecer (si no, quieto) */
export function Tween({ value, format, from = value }: { value: number; format: (n: number) => string; from?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(from)
  const first = useRef(format(from))
  const write = useRef(format)
  write.current = format
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const start = shown.current
    const put = (n: number) => {
      shown.current = n
      el.textContent = write.current(n)
    }
    if (start === value || isCalm()) return put(value)
    const began = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const k = Math.min(1, Math.max(0, now - began) / 700)
      put(k < 1 ? Math.round(start + (value - start) * (1 - (1 - k) ** 3)) : value)
      if (k < 1) frame = requestAnimationFrame(tick)
    })
    const done = window.setTimeout(() => put(value), 900)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(done)
    }
  }, [value])
  return <span ref={ref}>{first.current}</span>
}
