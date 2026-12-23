/**
 * Sonido del juego. Los efectos van con Web Audio (se decodifican una vez y se pueden superponer muchos); la música,
 * también, para que repita sin ningún corte. El volumen sale de Configuración → Sonido (música y efectos) y se aplica al instante.
 *
 * Para sumar un sonido: dejar el archivo en public/sfx/ (o public/music/) con el nombre que figura acá. Si un archivo
 * todavía no existe, ese sonido simplemente no suena (se intenta cargar una sola vez). Para tener variantes de un mismo
 * sonido (que no canse cuando se repite), agregar más archivos a su lista: se elige uno al azar cada vez.
 */
import { getSettings, subscribeSettings } from './settingsStore'
import { SONGS, type SongId } from './songs'

export type SoundId =
  // Armas
  | 'espada'
  | 'arco'
  | 'kunai'
  | 'kunai-remate'
  | 'platano'
  | 'cerveza'
  | 'eructo'
  | 'rayo'
  | 'sigilo'
  | 'antorcha'
  | 'antorcha-impacto'
  | 'calavera'
  | 'guinda'
  | 'critico'
  | 'espinas'
  | 'pentagrama'
  | 'luna'
  | 'fuego'
  | 'averno'
  | 'hacha'
  | 'verdugo'
  | 'alabarda'
  | 'rey'
  | 'tormenta'
  // Enemigos
  | 'golpe'
  | 'oleada'
  | 'jefe-muere'
  | 'flecha-maldita'
  | 'raices-aviso'
  | 'raices'
  | 'ahogado'
  | 'llorona-aviso'
  | 'llorona'
  // Jugador
  | 'jugador-herido'
  | 'jugadora-herida'
  | 'paso'
  | 'derrota'
  | 'latido'
  | 'manzana'
  | 'iman'
  | 'revivir'
  | 'tumba'
  // Compañeros
  | 'companero-caido'
  | 'marca'
  | 'frase'
  | 'sala-entra'
  | 'sala-sale'
  | 'sala-listo'
  // Progreso
  | 'gema'
  | 'moneda'
  | 'nivel'
  | 'elegir'
  | 'mejora'
  | 'cambiar'
  | 'descartar'
  | 'cofre'
  | 'maestria'
  | 'criatura'
  | 'logro'
  | 'mision'
  | 'evolucion'
  | 'compra'
  | 'personaje'
  // Interfaz
  | 'boton-hover'
  | 'boton-clic'
  | 'pausa'

interface SoundDef {
  /** Archivos en public/sfx/; con varios, se elige uno al azar */
  files: string[]
  /** Volumen propio de este sonido (0 a 1), antes del volumen de efectos */
  volume: number
  /** Segundos mínimos entre dos veces seguidas (los que pueden pasar cientos de veces por segundo) */
  gap?: number
  /** Cuántos de este sonido pueden estar sonando a la vez */
  voices?: number
  /** Variación de tono al azar (0.05 = ±5 %): hace que los repetidos no suenen idénticos */
  pitch?: number
  /** Velocidad (y tono) base: menos de 1 lo hace más grave y largo */
  rate?: number
  /** Segundos de espera antes de sonar (para que su golpe coincida con lo que pasa en pantalla) */
  delay?: number
  /** Probabilidad de que suene cada vez que se pide (para los que cansan si suenan siempre) */
  chance?: number
}

/** Tope de efectos sonando a la vez entre todos: con muchos enemigos o proyectiles no se satura */
const MAX_VOICES = 18

const sfx = (name: string, variants = 1) =>
  variants === 1 ? [`/sfx/${name}.ogg`] : Array.from({ length: variants }, (_, k) => `/sfx/${name}-${k + 1}.ogg`)

// Todos los archivos están normalizados al mismo pico: `volume` es el balance entre ellos.
export const SOUNDS: Record<SoundId, SoundDef> = {
  // Las armas suenan más bajo que el resto; la espada y el rayo, como mucho una vez por segundo
  espada: { files: sfx('espada', 2), volume: 0.26, gap: 1, voices: 1, pitch: 0.05 },
  arco: { files: sfx('arco', 4), volume: 0.23, gap: 0.06, voices: 2, pitch: 0.04 },
  kunai: { files: sfx('kunai'), volume: 0.2, gap: 0.07, voices: 2, pitch: 0.08 },
  // El estallido: el de la antorcha, más seco
  'kunai-remate': { files: sfx('antorcha-impacto'), volume: 0.26, gap: 0.1, voices: 2, pitch: 0.08, rate: 1.35 },
  // El Plátano usa el del hacha, más agudo
  platano: { files: sfx('hacha', 2), volume: 0.2, gap: 0.25, voices: 2, pitch: 0.06, rate: 1.3 },
  cerveza: { files: sfx('cerveza'), volume: 0.4, voices: 1 },
  eructo: { files: sfx('eructo'), volume: 0.5, voices: 1, pitch: 0.08 },
  rayo: { files: sfx('rayo'), volume: 0.26, gap: 1, voices: 1, pitch: 0.06 },
  sigilo: { files: sfx('sigilo'), volume: 0.26, voices: 1 },
  antorcha: { files: sfx('antorcha', 2), volume: 0.23, gap: 0.08, voices: 2, pitch: 0.06 },
  'antorcha-impacto': { files: sfx('antorcha-impacto'), volume: 0.4, gap: 0.08, voices: 2, pitch: 0.06 },
  // Usa el sonido de la antorcha al arrojarse, más grave
  calavera: { files: sfx('antorcha', 2), volume: 0.2, gap: 0.12, voices: 2, pitch: 0.06, rate: 0.7 },
  // La patada: el golpe, más grave
  guinda: { files: sfx('golpe', 2), volume: 0.3, gap: 0.1, voices: 2, pitch: 0.06, rate: 0.6 },
  critico: { files: sfx('critico', 3), volume: 0.22, gap: 0.08, voices: 2, pitch: 0.05 },
  // Impacto en un enemigo: en grupos grandes pegan decenas a la vez; con el espacio mínimo y 2 voces no se amontona
  golpe: { files: sfx('golpe', 2), volume: 0.2, gap: 0.12, voices: 2, pitch: 0.1 },
  espinas: { files: sfx('espinas'), volume: 0.25, gap: 0.15, voices: 2, pitch: 0.08 },
  // El golpe de cada uno cae justo cuando borra o mata (a los 0,2 s el Pentagrama; a los 0,47 s la Luna)
  pentagrama: { files: sfx('pentagrama', 3), volume: 0.45, voices: 1 },
  luna: { files: sfx('luna', 2), volume: 0.45, voices: 1, delay: 0.13 },
  // El fuego que deja el camino suena de fondo mientras arde; el del averno, más grave
  fuego: { files: sfx('fuego', 2), volume: 0.09, gap: 0.9, voices: 2, pitch: 0.06 },
  averno: { files: sfx('fuego', 2), volume: 0.11, gap: 0.9, voices: 2, pitch: 0.05, rate: 0.75 },
  // Las evoluciones usan el sonido de su arma, más grave y pesado
  hacha: { files: sfx('hacha', 2), volume: 0.28, gap: 0.6, voices: 1, pitch: 0.06 },
  verdugo: { files: sfx('hacha', 2), volume: 0.32, gap: 0.6, voices: 1, pitch: 0.05, rate: 0.75 },
  alabarda: { files: sfx('alabarda', 2), volume: 0.2, gap: 0.6, voices: 1, pitch: 0.05 },
  rey: { files: sfx('alabarda', 2), volume: 0.23, gap: 0.6, voices: 1, pitch: 0.04, rate: 0.78 },
  tormenta: { files: sfx('tormenta'), volume: 0.32, gap: 0.8, voices: 2, pitch: 0.06 },
  oleada: { files: sfx('oleada'), volume: 0.6 },
  'flecha-maldita': { files: sfx('flecha-maldita'), volume: 0.3, gap: 0.12, voices: 3, pitch: 0.08 },
  'raices-aviso': { files: sfx('raices-aviso'), volume: 0.4, voices: 1, pitch: 0.05 },
  raices: { files: sfx('raices'), volume: 0.55, voices: 1, pitch: 0.06 },
  ahogado: { files: sfx('ahogado', 2), volume: 0.22, gap: 0.5, voices: 2, pitch: 0.1 },
  'llorona-aviso': { files: sfx('llorona-aviso'), volume: 0.42, voices: 1, pitch: 0.04 },
  llorona: { files: sfx('llorona'), volume: 0.6, voices: 1, pitch: 0.04 },
  'jefe-muere': { files: sfx('jefe-muere'), volume: 0.75, voices: 1 },
  'jugador-herido': { files: sfx('herido-hombre', 3), volume: 0.5, gap: 1.7, voices: 1 },
  'jugadora-herida': { files: sfx('herida-mujer', 3), volume: 0.5, gap: 1.7, voices: 1 },
  paso: { files: sfx('paso'), volume: 0.022, gap: 0.2, voices: 1, pitch: 0.08 },
  derrota: { files: sfx('derrota'), volume: 0.8 },
  latido: { files: sfx('latido'), volume: 0.5, voices: 1 },
  manzana: { files: sfx('manzana'), volume: 0.38, voices: 2, pitch: 0.05 },
  iman: { files: sfx('iman'), volume: 0.35, voices: 1 },
  revivir: { files: sfx('revivir'), volume: 0.5, voices: 1 },
  tumba: { files: sfx('tumba'), volume: 0.55, voices: 1 },
  'companero-caido': { files: sfx('companero-caido'), volume: 0.55, voices: 1 },
  marca: { files: sfx('marca'), volume: 0.28, gap: 0.2, voices: 2 },
  frase: { files: sfx('frase'), volume: 0.22, gap: 0.2, voices: 2, pitch: 0.03 },
  'sala-entra': { files: sfx('sala-entra'), volume: 0.35, voices: 2 },
  'sala-sale': { files: sfx('sala-sale'), volume: 0.32, voices: 2 },
  'sala-listo': { files: sfx('sala-listo'), volume: 0.32, voices: 2 },
  gema: { files: sfx('gema'), volume: 0.12, gap: 0.04, voices: 3, pitch: 0.06 },
  moneda: { files: sfx('moneda'), volume: 0.08, gap: 1, voices: 1, pitch: 0.04 },
  nivel: { files: sfx('nivel'), volume: 0.7 },
  elegir: { files: sfx('elegir'), volume: 0.25 },
  mejora: { files: sfx('mejora'), volume: 0.3 },
  cambiar: { files: sfx('cambiar'), volume: 0.27, voices: 1 },
  descartar: { files: sfx('descartar'), volume: 0.25, voices: 1 },
  criatura: { files: sfx('criatura', 3), volume: 0.8, voices: 1 },
  cofre: { files: sfx('cofre'), volume: 0.7 },
  maestria: { files: sfx('maestria'), volume: 0.5, voices: 2 },
  logro: { files: sfx('logro'), volume: 0.8 },
  mision: { files: sfx('mision'), volume: 0.6, voices: 1 },
  // Un arma evoluciona (el golpe cae cuando aparece la nueva), una compra con monedas y un personaje nuevo
  evolucion: { files: sfx('evolucion'), volume: 0.55, voices: 1 },
  compra: { files: sfx('compra'), volume: 0.4, voices: 2, pitch: 0.03 },
  personaje: { files: sfx('personaje'), volume: 0.55, voices: 1 },
  'boton-hover': { files: sfx('boton-hover'), volume: 0.25, gap: 0.04 },
  'boton-clic': { files: sfx('boton-clic'), volume: 0.4, gap: 0.04 },
  pausa: { files: sfx('pausa'), volume: 0.5 },
}

/** Volumen de los efectos o de la música (0 a 1), con el general y el silencio aplicados */
const level = (k: 'music' | 'effects'): number => {
  const { audio } = getSettings()
  return audio.mute ? 0 : Math.min(1, (audio[k] / 100) * (audio.master / 100))
}

// ---------- Efectos ----------

let context: AudioContext | null = null
let voices = 0
let effectsGain: GainNode | null = null
/** Archivo → sonido decodificado (null si no existe o no se pudo decodificar; no se reintenta) */
const buffers = new Map<string, AudioBuffer | null>()
const loading = new Map<string, Promise<void>>()
const lastPlayed = new Map<SoundId, number>()
const playing = new Map<SoundId, number>()

function ensureContext(): AudioContext | null {
  if (context) return context
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  context = new Ctor()
  effectsGain = context.createGain()
  effectsGain.connect(context.destination)
  applyVolumes()
  return context
}

function load(file: string): Promise<void> {
  const ctx = ensureContext()
  if (!ctx || buffers.has(file)) return Promise.resolve()
  let pending = loading.get(file)
  if (!pending) {
    pending = fetch(file)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => void buffers.set(file, buffer))
      .catch(() => void buffers.set(file, null))
      .finally(() => loading.delete(file))
    loading.set(file, pending)
  }
  return pending
}

/** Descarga y decodifica de antemano (al empezar la partida), para que el primer disparo ya suene. */
export function preloadSounds(ids: SoundId[] = Object.keys(SOUNDS) as SoundId[]): void {
  for (const id of ids) for (const file of SOUNDS[id].files) void load(file)
}

/** Reproduce un efecto. Si todavía no cargó, lo carga y esta vez no suena (para no sonar tarde). */
export function playSound(id: SoundId): void {
  const ctx = ensureContext()
  const def = SOUNDS[id]
  if (!ctx || !effectsGain || !def || level('effects') <= 0) return
  const now = ctx.currentTime
  if (def.gap && now - (lastPlayed.get(id) ?? -Infinity) < def.gap) return
  if ((playing.get(id) ?? 0) >= (def.voices ?? 4) || voices >= MAX_VOICES) return
  if (def.chance !== undefined && Math.random() >= def.chance) return
  const file = def.files[Math.floor(Math.random() * def.files.length)]
  const buffer = buffers.get(file)
  if (buffer === undefined) {
    void load(file)
    return
  }
  if (!buffer) return
  lastPlayed.set(id, now)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = (def.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (def.pitch ?? 0))
  const gain = ctx.createGain()
  gain.gain.value = def.volume
  source.connect(gain).connect(effectsGain)
  playing.set(id, (playing.get(id) ?? 0) + 1)
  voices++
  source.onended = () => {
    playing.set(id, Math.max(0, (playing.get(id) ?? 1) - 1))
    voices = Math.max(0, voices - 1)
  }
  source.start(now + (def.delay ?? 0))
}

// ---------- Música ----------

/** Al cambiar de pista: lo que tarda la que suena en apagarse y la nueva en llegar a su volumen */
const MUSIC_FADE_OUT = 1.2
const MUSIC_FADE_IN = 1.8

interface Track {
  gain: GainNode
  /** Clima de la partida (ver `setMusicMood`): volumen y agudos */
  mood: GainNode
  filter: BiquadFilterNode
  /** Vacío mientras se descarga */
  source: AudioBufferSourceNode | null
  /** 0 a 1: cuánto del volumen de música de Configuración tiene ahora (sube o baja en los fundidos) */
  level: number
  /** Hacia dónde va `level` y a qué ritmo (por segundo); al llegar a 0 bajando, la pista se detiene */
  target: number
  rate: number
}

let music: Track | null = null
let musicId: SongId | null = null
/** Pistas que se están apagando */
const fading: Track[] = []
let fadeTimer = 0
let lastFade = 0
/** Pistas que no existen (no se reintentan) */
const missingMusic = new Set<SongId>()

const musicVolume = () => level('music')

function setVolume(track: Track): void {
  track.gain.gain.value = Math.max(0, Math.min(1, track.level * musicVolume()))
}

/** Avanza los fundidos (unas 30 veces por segundo mientras haya alguno en curso). */
function stepFades(): void {
  const now = performance.now()
  const dt = Math.min(0.2, (now - lastFade) / 1000)
  lastFade = now
  for (const track of [...fading, ...(music ? [music] : [])]) {
    if (track.level === track.target) continue
    const delta = track.rate * dt
    track.level = track.level < track.target ? Math.min(track.target, track.level + delta) : Math.max(track.target, track.level - delta)
    setVolume(track)
  }
  for (let i = fading.length - 1; i >= 0; i--) {
    if (fading[i].level > 0) continue
    fading[i].source?.stop()
    fading[i].gain.disconnect()
    fading.splice(i, 1)
  }
  if (!fading.length && (!music || music.level === music.target)) {
    window.clearInterval(fadeTimer)
    fadeTimer = 0
  }
}

function startFades(): void {
  if (fadeTimer) return
  lastFade = performance.now()
  fadeTimer = window.setInterval(stepFades, 33)
}

/** Cambia la música (null la apaga) con un fundido: la que suena baja de a poco y la nueva sube. Si ya suena esa pista, no la reinicia. */
export function playMusic(id: SongId | null): void {
  if (id === musicId) return
  musicId = id
  if (music) {
    music.target = 0
    music.rate = 1 / MUSIC_FADE_OUT
    fading.push(music)
    music = null
  }
  const ctx = id && !missingMusic.has(id) ? ensureContext() : null
  if (ctx && id) {
    const gain = ctx.createGain()
    const mood = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.connect(mood)
    mood.connect(gain)
    gain.connect(ctx.destination)
    const track: Track = { gain, mood, filter, source: null, level: 0, target: 1, rate: 1 / MUSIC_FADE_IN }
    music = track
    setVolume(track)
    applyMood(track, true)
    void startTrack(ctx, id, track)
  }
  startFades()
}

/** La primera pista pesa más que todo el menú: se baja recién cuando el menú ya se ve */
const shown = new Promise<void>((resolve) => {
  const later = () => window.setTimeout(resolve, 600)
  if (document.readyState === 'complete') later()
  else window.addEventListener('load', later, { once: true })
})

/** Descarga la pista y la pone en bucle. Antes del primer clic o tecla queda lista, y suena con ese gesto (ver `installAudio`). */
async function startTrack(ctx: AudioContext, id: SongId, track: Track): Promise<void> {
  const { file, loop } = SONGS[id]
  await shown
  if (music !== track) return
  try {
    const res = await fetch(file)
    if (!res.ok) throw new Error(String(res.status))
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer())
    // Mientras cargaba se pidió otra
    if (music !== track) return
    track.source = ctx.createBufferSource()
    track.source.buffer = buffer
    track.source.loop = true
    track.source.loopEnd = loop ?? buffer.duration
    track.source.connect(track.filter)
    applyMood(track, true)
    track.level = 0
    setVolume(track)
    track.source.start()
    startFades()
  } catch {
    missingMusic.add(id)
    if (music === track) music = null
  }
}

/** `quiet`: la partida está en pausa (baja y suena apagada); `boss`: hay un jefe (más fuerte y apenas más rápida) */
let moodNow = { quiet: false, boss: false }

function applyMood(track: Track, now = false): void {
  const at = track.gain.context.currentTime
  const slide = now ? 0.001 : 0.35
  track.mood.gain.setTargetAtTime(moodNow.quiet ? 0.5 : moodNow.boss ? 1.25 : 1, at, slide)
  track.filter.frequency.setTargetAtTime(moodNow.quiet ? 650 : 20000, at, slide)
  track.source?.playbackRate.setTargetAtTime(moodNow.boss && !moodNow.quiet ? 1.05 : 1, at, slide)
}

/** La música acompaña a la partida: apagada en la pausa, más intensa con un jefe */
export function setMusicMood(quiet: boolean, boss: boolean): void {
  if (moodNow.quiet === quiet && moodNow.boss === boss) return
  moodNow = { quiet, boss }
  if (music) applyMood(music)
}

// ---------- Volumen y desbloqueo ----------

function applyVolumes(): void {
  if (effectsGain) effectsGain.gain.value = level('effects')
  for (const track of [...fading, ...(music ? [music] : [])]) setVolume(track)
}
subscribeSettings(applyVolumes)

/**
 * Los navegadores no dejan sonar nada hasta que la persona hace clic o toca una tecla. Esto se engancha una vez (desde
 * main.tsx): con el primer gesto se activa el audio y arranca la música que estaba pedida. También pone el sonido de los
 * botones de toda la interfaz (pasar el mouse y hacer clic).
 */
export function installAudio(): void {
  const unlock = () => {
    const ctx = ensureContext()
    if (ctx && ctx.state === 'suspended') void ctx.resume()
  }
  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('keydown', unlock, true)
  // Al apretar (no al soltar): si no, el clic suena con retraso
  document.addEventListener('pointerdown', (event) => {
    if (event.button === 0 && (event.target as Element | null)?.closest?.('button:not(:disabled)')) playSound('boton-clic')
  }, true)
  document.addEventListener('pointerover', (event) => {
    const button = (event.target as Element | null)?.closest?.('button:not(:disabled)')
    const from = (event.relatedTarget as Element | null)?.closest?.('button')
    if (button && button !== from) playSound('boton-hover')
  }, true)
}
