// Pantalla siempre encendida mientras se juega: sin tocar la pantalla (o con un joystick), el celular la apagaría.
import { useEffect } from 'react'

export function useWake(on: boolean): void {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return
    let off = false
    let lock: WakeLockSentinel | null = null
    // El navegador la suelta al ocultar la página: al volver hay que pedirla de nuevo
    const ask = () => {
      if (document.hidden || (lock && !lock.released)) return
      navigator.wakeLock.request('screen').then(
        (got) => (off ? void got.release() : (lock = got)),
        () => undefined, // sin permiso o con ahorro de batería
      )
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      off = true
      document.removeEventListener('visibilitychange', ask)
      void lock?.release()
    }
  }, [on])
}
