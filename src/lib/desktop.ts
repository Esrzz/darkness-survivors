// La aplicación de Windows (tools/app/) es una ventana con este mismo sitio adentro. Acá está lo que se le puede pedir:
// la presencia en Discord, la pantalla completa y bajar su versión nueva.
import { DISCORD_APP } from '../../shared/discord'

interface Bridge {
  postMessage: (message: unknown) => void
  addEventListener: (type: 'message', listener: (event: { data: unknown }) => void) => void
  removeEventListener: (type: 'message', listener: (event: { data: unknown }) => void) => void
}
const bridge = (window as { chrome?: { webview?: Bridge } }).chrome?.webview
const appVersion = (window as { __DS_APP?: string }).__DS_APP
/** Se está jugando en la aplicación de Windows */
export const inApp = !!bridge && !!appVersion

/** La computadora es de Windows (y no se está ya en la aplicación): se le puede ofrecer */
export const canDownload = !inApp && /Windows NT/.test(navigator.userAgent)
export const INSTALLER = '/app/DarknessSurvivors-Instalador.exe'

export const toggleAppScreen = () => bridge?.postMessage({ t: 'pantalla' })
/** La aplicación avisa si quedó en pantalla completa */
export function onAppScreen(listener: (on: boolean) => void): () => void {
  if (!inApp || !bridge) return () => undefined
  const hear = ({ data }: { data: unknown }) => {
    const m = data as { t?: string; si?: boolean }
    if (m?.t === 'completa') listener(!!m.si)
  }
  bridge.addEventListener('message', hear)
  return () => bridge.removeEventListener('message', hear)
}

// ---------- presencia en Discord ----------

export interface Presence {
  /** Primera línea (el mapa) y segunda (el personaje y su nivel) */
  details: string
  state?: string
  /** Desde cuándo (ms): Discord muestra el tiempo que pasó */
  since?: number
  /** Cuántos juegan, si es en red */
  party?: { size: number; max: number }
}
let shown = ''
export function showPresence(p: Presence): void {
  if (!inApp || !DISCORD_APP) return
  const actividad = {
    details: p.details,
    ...(p.state ? { state: p.state } : {}),
    ...(p.since ? { timestamps: { start: p.since } } : {}),
    ...(p.party ? { party: { size: [p.party.size, p.party.max] } } : {}),
    assets: { large_image: 'https://darkness-survivors.gamingzone.workers.dev/icono-512.png', large_text: 'Darkness Survivors' },
  }
  const text = JSON.stringify(actividad)
  if (text === shown) return
  shown = text
  bridge?.postMessage({ t: 'presencia', app: DISCORD_APP, actividad })
}

// ---------- versión nueva ----------

export type Update = { kind: 'app' | 'game'; version: string }
const TRIED = 'ds-actualizado'
const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

/** Pregunta al servidor si hay una versión nueva de la aplicación o del juego (sin conexión, no) */
export async function findUpdate(): Promise<Update | null> {
  if (!inApp) return null
  try {
    const res = await fetch('/version.json', { cache: 'no-store', signal: AbortSignal.timeout(6000) })
    const now = (await res.json()) as { juego?: string; app?: string }
    if (now.app && newer(now.app, appVersion!)) return { kind: 'app', version: now.app }
    const mine = document.querySelector<HTMLMetaElement>('meta[name="ds-version"]')?.content
    // Recién publicado, el servidor puede dar un rato la página anterior: ya se intentó, que no quede trabado
    if (mine && now.juego && now.juego !== mine && sessionStorage.getItem(TRIED) !== now.juego) return { kind: 'game', version: now.juego }
  } catch {
    /* sin conexión: se juega con lo que hay */
  }
  return null
}

/** Descarga la versión nueva y la abre. Si sale bien, la aplicación se cierra o la página se recarga: no vuelve. */
export async function applyUpdate(update: Update, onProgress: (percent: number) => void): Promise<never> {
  if (update.kind === 'app') {
    return new Promise((_, reject) => {
      const hear = ({ data }: { data: unknown }) => {
        const m = data as { t?: string; n?: number; texto?: string }
        if (m?.t === 'avance') onProgress(m.n ?? 0)
        if (m?.t !== 'error') return
        bridge!.removeEventListener('message', hear)
        reject(new Error(m.texto))
      }
      bridge!.addEventListener('message', hear)
      bridge!.postMessage({ t: 'actualizar' })
    })
  }
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) {
    await reg.update()
    for (let i = 0; i < 240 && (reg.installing || reg.waiting); i++) await new Promise((r) => setTimeout(r, 250))
    await new Promise<void>((resolve) => {
      const { port1, port2 } = new MessageChannel()
      // Si deja de avanzar se sigue igual: lo que falte se baja jugando
      let timer = window.setTimeout(resolve, 20_000)
      port1.onmessage = ({ data }: MessageEvent<{ n: number; done?: boolean }>) => {
        window.clearTimeout(timer)
        onProgress(data.n)
        if (data.done) resolve()
        else timer = window.setTimeout(resolve, 20_000)
      }
      if (reg.active) reg.active.postMessage({ t: 'guardar', all: true }, [port2])
      else resolve()
    })
  }
  sessionStorage.setItem(TRIED, update.version)
  location.reload()
  return new Promise(() => undefined)
}
