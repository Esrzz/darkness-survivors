import { createGround, drawGround, type Ground } from './ground'
import { MAPS, type MapId } from './maps'
import { growthAt } from './characters'
import { passiveBonus, withShop } from './upgrades'
import { drawSigil } from './sigil'
import { drawFires, drawTorches, drawFlames } from './torch'
import { isBoss, BURST_TIME, DEATH_TIME, HIT_TIME, MARK_TIME, ENEMY_HURT_TIME, maxHealth, PLAYER_HURT_TIME, type EnemyKind, type Game, type Player, ENEMY_SPEED, ENEMY_SPEED_PER_MINUTE } from './engine'
import { TALK_RADIUS } from './merchant'
import { FRAME_HEIGHT, FRAME_WIDTH, WALK_FRAMES } from './sprite'
import { ENEMY_HEAD, ALABARDA, HACHA, VERDUGO, reyEchoPoints, echoRadius, type Axe, CALAVERA, GUINDA, type Ball, type Skull, isOrbital, LEVEL_FLASH_TIME, LUNA, ORBIT_OFFSET_Y, ORBITALS, orbPosition, orbScale, PENTAGRAMA, RAYO, SLASH, GEMELOS, stormFrame, type Echo, type OrbitalId, type Strike, type Swing, type WeaponId } from './weapons'

// Dibujo del juego en un <canvas>. Los sprites se preparan una sola vez (las gemas se pre-dibujan en un canvas
// fuera de pantalla, los enemigos vienen de una hoja) y cada cuadro solo se copia con drawImage: es lo que permite
// cientos de enemigos a la frecuencia del monitor.

const PAD = 8 // margen para que entre la sombra dentro del sprite

// Medidas del jugador en pantalla; el origen es el centro de colisión: PLAYER_AXIS es el eje del cuerpo (la capa
// sobresale hacia atrás) y PLAYER_FEET los pies.
const PLAYER_WIDTH = 52
const PLAYER_HEIGHT = 72
const PLAYER_AXIS = 34
const PLAYER_FEET = 28
/** Eje de la Criatura dentro de su cuadro (es más ancha y va centrada) */
const MERCHANT_AXIS = 26
export const WALK_FPS = 12

// Las hojas de los enemigos son una fila de 11 cuadros mirando a la derecha. Cada tipo tiene el tamaño de su cuadro en
// la hoja (frameWidth × frameHeight) y el tamaño con que se dibuja en pantalla (width × height, con el mismo aspecto
// que el cuadro). El dibujo visible mide unos 72 px de alto, igual que el del jugador. `feet` es la línea de los pies
// del cuadro respecto del centro de colisión: el dibujo deja unos 2-4 px libres abajo, así que sus pies quedan a +28,
// igual que PLAYER_FEET.
const ENEMY_FRAMES = 11
const ENEMY_LOOKS: Record<EnemyKind, { frameWidth: number; frameHeight: number; width: number; height: number; feet: number; frames?: number }> = {
  zombie: { frameWidth: 256, frameHeight: 352, width: 60, height: 82, feet: 30 },
  ghost: { frameWidth: 132, frameHeight: 173, width: 59, height: 77, feet: 32 },
  // Cuervo: 11 cuadros de 132 × 182; el cuerpo queda a la altura del centro de colisión
  cuervo: { frameWidth: 132, frameHeight: 182, width: 55, height: 76, feet: 34 },
  // Esqueleto con escudo y Sepulturero: hojas de 12 cuadros (el jefe se dibuja unas tres veces más grande que un zombi)
  esqueleto: { frameWidth: 153, frameHeight: 240, width: 51, height: 80, feet: 30, frames: 12 },
  cerco: { frameWidth: 153, frameHeight: 240, width: 51, height: 80, feet: 30, frames: 12 },
  sepulturero: { frameWidth: 270, frameHeight: 300, width: 200, height: 222, feet: 55, frames: 12 },
  rey: { frameWidth: 254, frameHeight: 300, width: 212, height: 250, feet: 60, frames: 12 },
}
const framesOf = (kind: EnemyKind): number => ENEMY_LOOKS[kind].frames ?? ENEMY_FRAMES
/** Corrimiento del cuerpo del zombi en cada cuadro de su hoja (px de la hoja): se descuenta para que no tiemble */
const ZOMBIE_SHIFT = [0, 0, 0, 2.3, 0.9, 1.7, 2.2, 2.9, 4.4, 2.6, 0]

/** Cuadros por segundo de cada enemigo: el cuervo aletea rápido; el zombi arrastra los pies */
const ENEMY_FPS: Record<EnemyKind, number> = { zombie: 9, ghost: 9, cuervo: 17, esqueleto: 8, sepulturero: 5, cerco: 0, rey: 6 }
/** Altura de la barra de vida de un enemigo, arriba de su cabeza (que queda a unos 44 px sobre el centro de colisión) */
const ENEMY_BAR_Y = -49
/** La del jefe: más grande, arriba de la lápida */
const BOSS_BAR = { y: -186, width: 150, height: 10 }
/** La del Rey esqueleto, arriba de la corona */
const KING_BAR = { y: -208, width: 190, height: 12 }

export interface Sprites {
  dpr: number
  /** Hojas de animación de los enemigos */
  zombie: HTMLImageElement
  ghost: HTMLImageElement
  raven: HTMLImageElement
  skeleton: HTMLImageElement
  boss: HTMLImageElement
  king: HTMLImageElement
  /** Ícono del Camino infernal, para el destello al mejorarlo */
  trailIcon: HTMLImageElement
  gem: HTMLCanvasElement
  redGem: HTMLCanvasElement
  /** La flecha del arco, horizontal y con la punta a la derecha */
  arrow: HTMLImageElement
  /** El kunai en vuelo, horizontal y con la punta a la derecha */
  kunai: HTMLImageElement
  /** Hoja del rayo: 11 cuadros en fila */
  rayo: HTMLImageElement
  /** Hoja del jugador ya teñida; null mientras carga */
  player: HTMLCanvasElement | null
  /** Hojas de los compañeros (en red), por id de jugador */
  others: Record<string, HTMLCanvasElement>
  sword: HTMLImageElement
  /** La alabarda, horizontal, con la punta a la derecha y la hoja abajo (y la del rey, igual) */
  halberd: HTMLImageElement
  halberdRey: HTMLImageElement
  /** El hacha y la del verdugo (diagonales, giran en el aire) */
  axe: HTMLImageElement
  axeVerdugo: HTMLImageElement
  /** Calavera: hoja de 5 cuadros (mira a la izquierda) y su ícono */
  skull: HTMLImageElement
  skullIcon: HTMLImageElement
  /** Guinda en vuelo, y su ícono */
  ball: HTMLImageElement
  ballIcon: HTMLImageElement
  /** Coro de calaveras: la misma hoja con fuego verde, y su ícono */
  skullCoro: HTMLImageElement
  coroIcon: HTMLImageElement
  /** Juramento eterno: el círculo rosa y su ícono */
  sigilJuramento: HTMLImageElement
  juramentoIcon: HTMLImageElement
  /** Senda del averno: el fuego violeta y su ícono */
  fireAverno: HTMLImageElement
  avernoIcon: HTMLImageElement
  /** Hojas de la activación del Pentagrama y de la Profecía sangrienta (luz sobre negro) y sus íconos */
  pentagram: HTMLImageElement
  moon: HTMLImageElement
  pentagramIcon: HTMLImageElement
  moonIcon: HTMLImageElement
  /** Ícono del rayo, para el destello al mejorarlo */
  rayoIcon: HTMLImageElement
  /** El círculo del Sigilo sagrado y su ícono */
  sigil: HTMLImageElement
  sigilIcon: HTMLImageElement
  thornsIcon: HTMLImageElement
  /** Sol, Luna y Eclipse (el dibujo que gira) y la manzana del suelo */
  orbs: Record<OrbitalId, HTMLImageElement>
  apple: HTMLImageElement
  /** Imán del suelo (el ícono de la pasiva) */
  magnet: HTMLImageElement
  coin: HTMLImageElement
  merchant: HTMLImageElement
  /** Antorcha: en vuelo, la hoja del fuego del suelo y su ícono */
  torch: HTMLImageElement
  fire: HTMLImageElement
  torchIcon: HTMLImageElement
  ground: Ground
  /** Hojas de enemigos ya escaladas al tamaño de pantalla (normal y en rojo, para el golpe); se arman al cargar cada hoja */
  enemySheets: Partial<Record<EnemyKind, EnemySheet>>
  /** El jugador teñido de rojo (para el golpe), armado a partir de `player` */
  playerHurt: Map<HTMLCanvasElement, HTMLCanvasElement>
  /** El signo de pregunta del suelo, ya dibujado */
  chest: HTMLCanvasElement
  /** La flecha con su contorno claro, armada una vez al cargar */
  arrowLit?: HTMLCanvasElement
  /** Evoluciones: flecha del Arco compuesto (y con contorno), kunai gemelo, Espada vampírica (horizontales, punta a la
   * derecha), hoja de la Tormenta magnética (12 cuadros en fila, con el suelo a la misma altura) y su ícono */
  arrowCompuesto: HTMLImageElement
  arrowCompuestoLit?: HTMLCanvasElement
  kunaiGemelos: HTMLImageElement
  swordVampirica: HTMLImageElement
  tormenta: HTMLImageElement
  tormentaIcon: HTMLImageElement
}

/** Margen del contorno claro de la flecha */
const ARROW_OUTLINE = 4

/**
 * Flecha con un contorno claro alrededor (mismo tamaño de flecha): la despega del pasto. Se arma una sola vez, porque
 * dibujar sombras en cada flecha de cada cuadro es caro.
 */
function outlinedArrow(arrow: HTMLImageElement, height: number, dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil((ARROW_LENGTH + ARROW_OUTLINE * 2) * dpr)
  canvas.height = Math.ceil((height + ARROW_OUTLINE * 2) * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  ctx.imageSmoothingQuality = 'high'
  ctx.shadowColor = 'rgba(255, 250, 228, 1)'
  ctx.shadowBlur = 2.5 * dpr
  // Dos pasadas con sombra arman el contorno; la última, sin sombra, deja la flecha nítida encima
  for (let i = 0; i < 2; i++) ctx.drawImage(arrow, ARROW_OUTLINE, ARROW_OUTLINE, ARROW_LENGTH, height)
  ctx.shadowColor = 'transparent'
  ctx.drawImage(arrow, ARROW_OUTLINE, ARROW_OUTLINE, ARROW_LENGTH, height)
  return canvas
}

/**
 * Hoja de un enemigo escalada una sola vez al tamaño con que se dibuja (por la densidad de píxeles de la pantalla), con
 * un margen vacío entre cuadros. Así cada enemigo se copia 1:1 (mucho más barato que achicar la hoja original cada
 * cuadro) y el suavizado no arrastra bordes del cuadro vecino (las rayitas que aparecían al costado de los cuervos).
 */
interface EnemySheet {
  normal: HTMLCanvasElement
  hurt: HTMLCanvasElement
  /** Tamaño de cada celda en la hoja escalada (en píxeles reales) y el margen alrededor del dibujo */
  cellWidth: number
  cellHeight: number
  gutter: number
}

const SHEET_GUTTER = 3

/** Copia teñida de rojo de un dibujo (conserva su transparencia). */
function tintRed(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, 0, 0)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = 'rgba(255, 36, 36, 0.62)'
  ctx.fillRect(0, 0, width, height)
  return canvas
}

function buildEnemySheet(image: HTMLImageElement, kind: EnemyKind, dpr: number): EnemySheet {
  const look = ENEMY_LOOKS[kind]
  const w = Math.ceil(look.width * dpr)
  const h = Math.ceil(look.height * dpr)
  const gutter = SHEET_GUTTER
  const cellWidth = w + gutter * 2
  const cellHeight = h + gutter * 2
  const normal = document.createElement('canvas')
  normal.width = cellWidth * framesOf(kind)
  normal.height = cellHeight
  const ctx = normal.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  for (let i = 0; i < framesOf(kind); i++) {
    // Cada cuadro se recorta de a uno: lo que hay fuera de su celda en la hoja original nunca entra
    const frame = document.createElement('canvas')
    frame.width = w
    frame.height = h
    const f = frame.getContext('2d')!
    f.imageSmoothingQuality = 'high'
    f.drawImage(image, i * look.frameWidth, 0, look.frameWidth, look.frameHeight, 0, 0, w, h)
    ctx.drawImage(frame, i * cellWidth + gutter, gutter)
  }
  return { normal, hurt: tintRed(normal, normal.width, normal.height), cellWidth, cellHeight, gutter }
}

function makeSprite(size: number, dpr: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(size * dpr)
  canvas.height = Math.ceil(size * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  paint(ctx)
  return canvas
}

export function createSprites(dpr: number, map: MapId = 'pradera'): Sprites {
  const zombie = new Image()
  zombie.src = '/game/zombie-cartoon.png'
  const ghost = new Image()
  ghost.src = '/game/ghost.png'
  const raven = new Image()
  raven.src = '/game/raven.png'
  const skeleton = new Image()
  skeleton.src = '/game/esqueleto.png'
  const boss = new Image()
  boss.src = '/game/sepulturero.png'
  // Gema: rombo azul violáceo con una cara más clara. La roja junta la experiencia cuando hay demasiadas en pantalla
  const gem = makeGem(dpr, '#3d4a8a', '#8fa0e0')
  const redGem = makeGem(dpr, '#8f1d22', '#f07a6e')
  const rayoIcon = new Image()
  rayoIcon.src = '/game/icons/rayo.png'
  const sigil = new Image()
  sigil.src = '/game/spells/sigilo.webp'
  const thornsIcon = new Image()
  thornsIcon.src = '/game/icons/espinas.png'
  const sigilIcon = new Image()
  sigilIcon.src = '/game/icons/sigilo.png'
  const sword = new Image()
  sword.src = '/game/sword.png'
  const halberd = new Image()
  halberd.src = '/game/alabarda.png'
  const image = (src: string) => Object.assign(new Image(), { src })
  const pentagram = image('/game/pentagrama/pentagrama.webp')
  const moon = image('/game/pentagrama/luna.webp')
  const pentagramIcon = image('/game/icons/pentagrama.png')
  const moonIcon = image('/game/icons/luna.png')
  const arrow = new Image()
  arrow.src = '/game/arrow.png'
  const kunai = new Image()
  kunai.src = '/game/kunai.png'
  const rayo = new Image()
  rayo.src = '/game/rayo.png'
  const torch = new Image()
  torch.src = '/game/antorcha/vuelo.png'
  const fire = new Image()
  fire.src = '/game/antorcha/fuego.png'
  const torchIcon = new Image()
  torchIcon.src = '/game/icons/antorcha.png'
  const orbs = { sol: image('/game/sol.png'), lunar: image('/game/lunar.png'), eclipse: image('/game/eclipse.png') }
  const apple = image('/game/manzana.png')
  const magnet = image('/game/icons/iman.png')
  const coin = image('/game/moneda.png')
  const evolved = {
    arrowCompuesto: image('/game/arrow-compuesto.png'),
    kunaiGemelos: image('/game/kunai-gemelos.png'),
    swordVampirica: image('/game/sword-vampirica.png'),
    tormenta: image('/game/tormenta.webp'),
    tormentaIcon: image('/game/icons/tormenta.png'),
    halberdRey: image('/game/alabarda-rey.png'),
    axe: image('/game/hacha.png'),
    axeVerdugo: image('/game/verdugo.png'),
    skull: image('/game/calavera.png'),
    ball: image('/game/guinda.png'),
    ballIcon: image('/game/icons/guinda.png'),
    skullIcon: image('/game/icons/calavera.png'),
    merchant: image('/game/criatura.png'),
    king: image('/game/rey-esqueleto.png'),
    trailIcon: image('/game/icons/camino.png'),
    skullCoro: image('/game/calavera-coro.png'),
    coroIcon: image('/game/icons/coro.png'),
    sigilJuramento: image('/game/spells/juramento.webp'),
    juramentoIcon: image('/game/icons/juramento.png'),
    fireAverno: image('/game/antorcha/fuego-averno.png'),
    avernoIcon: image('/game/icons/averno.png'),
  }
  return { ...evolved, dpr, zombie, ghost, raven, skeleton, boss, gem, redGem, arrow, kunai, rayo, rayoIcon, sigil, sigilIcon, thornsIcon, orbs, apple, magnet, coin, torch, fire, torchIcon, player: null, others: {}, sword, halberd, pentagram, moon, pentagramIcon, moonIcon, ground: createGround(MAPS[map], dpr), enemySheets: {}, playerHurt: new Map(), chest: makeChest(dpr) }
}

/** Signo de pregunta del suelo: un medallón dorado que brilla, con el signo en el medio. */
const CHEST_SIZE = 44
function makeChest(dpr: number): HTMLCanvasElement {
  return makeSprite(CHEST_SIZE + PAD * 4, dpr, (ctx) => {
    const c = (CHEST_SIZE + PAD * 4) / 2
    const glow = ctx.createRadialGradient(c, c, 4, c, c, c)
    glow.addColorStop(0, 'rgba(255, 226, 140, 0.75)')
    glow.addColorStop(0.55, 'rgba(255, 196, 80, 0.25)')
    glow.addColorStop(1, 'rgba(255, 196, 80, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, c * 2, c * 2)
    ctx.beginPath()
    ctx.arc(c, c, CHEST_SIZE / 2 - 3, 0, Math.PI * 2)
    const face = ctx.createLinearGradient(0, c - 20, 0, c + 20)
    face.addColorStop(0, '#5a3a1a')
    face.addColorStop(1, '#24150b')
    ctx.fillStyle = face
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#e8b84a'
    ctx.stroke()
    ctx.font = `700 28px Cinzel, 'Times New Roman', serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffe39a'
    ctx.shadowColor = 'rgba(255, 210, 110, 0.9)'
    ctx.shadowBlur = 8
    ctx.fillText('?', c, c + 2)
  })
}

// Hoja del rayo: cada cuadro mide RAYO_FRAME_WIDTH × RAYO_FRAME_HEIGHT; el punto donde cae está en RAYO_GROUND (línea del
// suelo dentro del cuadro) y el rayo se dibuja a la escala que hace que el golpe cubra el radio del daño.
const RAYO_FRAME_WIDTH = 120
const RAYO_FRAME_HEIGHT = 380
const RAYO_GROUND = 358
/** Radio de daño al que corresponde el dibujo a escala 1 (el estallido del cuadro más ancho mide unos 100 px) */
const RAYO_SCALE_RADIUS = 48
/** Los pies de un enemigo quedan unos 24 px debajo de su centro de colisión: ahí cae el rayo */
const RAYO_FEET = 24

const ease = (t: number) => 1 - (1 - t) * (1 - t)

/** Rayo cayendo: el cuadro sale del tiempo transcurrido, y el dibujo se ancla al punto de impacto en el suelo. */
function drawStrike(ctx: CanvasRenderingContext2D, strike: Strike, clock: number, sheet: HTMLImageElement) {
  const frame = Math.min(RAYO.frames - 1, Math.floor((clock - strike.at) * RAYO.fps))
  if (frame < 0) return
  const scale = strike.radius / RAYO_SCALE_RADIUS
  ctx.drawImage(
    sheet,
    frame * RAYO_FRAME_WIDTH, 0, RAYO_FRAME_WIDTH, RAYO_FRAME_HEIGHT,
    strike.x - (RAYO_FRAME_WIDTH * scale) / 2, strike.y + RAYO_FEET - RAYO_GROUND * scale,
    RAYO_FRAME_WIDTH * scale, RAYO_FRAME_HEIGHT * scale,
  )
}
/** Hoja de la Tormenta magnética: cuadros de 288 × 336, con el suelo (donde cae) a 236 del borde de arriba */
const STORM_FRAME_WIDTH = 288
const STORM_FRAME_HEIGHT = 336
const STORM_GROUND = 236
/** Radio de golpe al que corresponde el dibujo a escala 1 (el estallido mide unos 266 px de ancho) */
const STORM_SCALE_RADIUS = 83

function drawStorm(ctx: CanvasRenderingContext2D, strike: Strike, clock: number, sheet: HTMLImageElement) {
  const frame = stormFrame(clock - strike.at)
  if (frame < 0) return
  const scale = strike.radius / STORM_SCALE_RADIUS
  ctx.drawImage(
    sheet,
    frame * STORM_FRAME_WIDTH, 0, STORM_FRAME_WIDTH, STORM_FRAME_HEIGHT,
    strike.x - (STORM_FRAME_WIDTH * scale) / 2, strike.y + RAYO_FEET - STORM_GROUND * scale,
    STORM_FRAME_WIDTH * scale, STORM_FRAME_HEIGHT * scale,
  )
}

const SWORD_LENGTH = 64
const ARROW_LENGTH = 40
const KUNAI_LENGTH = 42
const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/** Lo que tarda la espada en barrer; el resto de `SLASH.time` el halo se queda brillando y se apaga */
const SWING_TIME = 0.2

/**
 * Halo del tajo: una media luna de luz que sigue a la punta de la espada. Nace fina, engrosa hasta la hoja y, cuando el
 * barrido termina, se queda un momento entera y se apaga. Tiene tres capas: un resplandor ancho y tenue, el filo
 * azul acero y un brillo blanco en el borde de afuera. Se dibuja sumando luz (`lighter`) para que brille sobre el pasto.
 */
/** Colores del halo (resplandor, filo y borde): el de la espada, azul acero; el de la Espada vampírica, de sangre */
const TRAIL_STEEL = ['120, 150, 230', '150, 175, 235', '255, 255, 255']
const TRAIL_BLOOD = ['200, 20, 30', '235, 50, 50', '255, 190, 180']

function drawTrail(ctx: CanvasRenderingContext2D, head: number, t: number, fade: number, radius = SLASH.radius, from = SLASH.from, colors = TRAIL_STEEL) {
  const tail = Math.max(toRadians(from - 8), head - toRadians(150))
  if (head - tail < 0.02) return
  const outer = radius + 2
  const steps = 22
  const point = (i: number, thickness: number): [number, number] => {
    const k = i / steps
    const a = tail + (head - tail) * k
    // Grosor en forma de media luna: fino en la cola, máximo justo antes de la punta
    const shape = Math.sin(Math.min(1, k * 1.08) * Math.PI * 0.5) ** 1.6
    const r = outer - thickness * shape
    return [Math.cos(a) * r, Math.sin(a) * r]
  }
  const crescent = (thickness: number, color: string, alpha: number) => {
    const gradient = ctx.createLinearGradient(...point(0, 0), ...point(steps, 0))
    gradient.addColorStop(0, `rgba(${color}, 0)`)
    gradient.addColorStop(0.5, `rgba(${color}, ${alpha * 0.45})`)
    gradient.addColorStop(1, `rgba(${color}, ${alpha})`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) ctx.lineTo(...point(i, 0))
    for (let i = steps; i >= 0; i--) ctx.lineTo(...point(i, thickness))
    ctx.fill()
  }
  // Mientras barre, la media luna crece; al terminar se ensancha un poco al apagarse
  const grow = t < 1 ? 1 : 1 + 0.25 * (t - 1)
  ctx.save()
  // La luz se suma para que brille; el halo de sangre no (sumado al pasto verde, el rojo se vuelve amarillo)
  ctx.globalCompositeOperation = colors === TRAIL_BLOOD ? 'source-over' : 'lighter'
  crescent(34 * grow, colors[0], 0.28 * fade) // resplandor
  crescent(18 * grow, colors[1], 0.75 * fade) // filo
  crescent(7, colors[2], 0.95 * fade) // brillo del borde
  ctx.restore()
}

/** La espada barre el abanico dejando un halo de luz; la espada se va con el barrido y el halo se apaga un poco después. */
function drawSlash(ctx: CanvasRenderingContext2D, x: number, y: number, facing: 1 | -1, since: number, sword: HTMLImageElement, size = 1, blood = false, full = false) {
  // Un golpe de la cadena que todavía no se dio (o, en red, que se dibuja un instante antes) no se ve
  if (since < 0 || since >= SLASH.time) return
  const t = since / SWING_TIME // 0..1 mientras barre; más de 1 cuando ya terminó
  // La vuelta entera (Espada vampírica) gira alrededor del jugador
  const turn = full ? 360 : SLASH.to - SLASH.from
  const angle = toRadians(SLASH.from + turn * ease(Math.min(1, t)))
  const linger = Math.max(0, (since - SWING_TIME) / (SLASH.time - SWING_TIME))
  ctx.save()
  ctx.translate(x + (full ? 0 : SLASH.originX * facing), y + SLASH.originY)
  ctx.scale(facing * size, size)
  drawTrail(ctx, angle, t, 1 - linger, SLASH.radius, SLASH.from, blood ? TRAIL_BLOOD : TRAIL_STEEL)
  if (sword.complete && sword.naturalWidth && t < 1.35) {
    const height = (SWORD_LENGTH * sword.naturalHeight) / sword.naturalWidth
    ctx.globalAlpha = fx * (t < 1 ? 1 : Math.max(0, 1 - (t - 1) / 0.35))
    ctx.rotate(angle)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(sword, SLASH.radius - SWORD_LENGTH, -height / 2, SWORD_LENGTH, height)
  }
  ctx.restore()
}

/** Largo de la alabarda al barrer (el doble que la espada, como su alcance) */
const HALBERD_LENGTH = 168

/**
 * Golpe pesado de la alabarda: en vez de la media luna fina del tajo, un abanico lleno que se va llenando detrás de la
 * hoja, de luz ámbar que se apaga hacia el centro, con un filo dorado en el borde de afuera. `head` es el ángulo de la hoja.
 */
function drawCleave(ctx: CanvasRenderingContext2D, head: number, fade: number, spread?: number) {
  const from = toRadians(spread !== undefined ? -spread : ALABARDA.from)
  if (head - from < 0.02 || fade <= 0) return
  const outer = ALABARDA.radius
  const inner = outer * 0.35
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const glow = ctx.createRadialGradient(0, 0, inner, 0, 0, outer)
  glow.addColorStop(0, 'rgba(255, 150, 60, 0)')
  glow.addColorStop(0.7, `rgba(255, 150, 60, ${0.16 * fade})`)
  glow.addColorStop(1, `rgba(255, 190, 90, ${0.42 * fade})`)
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(0, 0, outer, from, head)
  ctx.arc(0, 0, inner, head, from, true)
  ctx.closePath()
  ctx.fill()
  // Filo: más grueso y brillante cerca de la hoja
  const steps = 16
  for (let i = 0; i < steps; i++) {
    const a0 = from + ((head - from) * i) / steps
    const a1 = from + ((head - from) * (i + 1)) / steps
    const k = (i + 1) / steps
    ctx.strokeStyle = `rgba(255, 225, 150, ${0.85 * fade * k})`
    ctx.lineWidth = 2 + 6 * k
    ctx.beginPath()
    ctx.arc(0, 0, outer - 3, a0, a1)
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * Barrido de la alabarda: hacia donde mira el jugador (girado a ese ángulo). Hacia la izquierda se espeja para que barra de
 * arriba hacia abajo, igual que hacia la derecha.
 */
function drawHalberd(ctx: CanvasRenderingContext2D, x: number, y: number, swing: Swing, since: number, image: HTMLImageElement) {
  if (since < -ALABARDA.windup || since >= ALABARDA.time) return
  if (since < 0) {
    drawHalberdWindup(ctx, x, y, swing, since + ALABARDA.windup, image)
    return
  }
  const t = since / ALABARDA.swingTime
  const from = swing.spread !== undefined ? -swing.spread : ALABARDA.from
  const to = swing.spread !== undefined ? swing.spread : ALABARDA.to
  const angle = toRadians(from + (to - from) * ease(Math.min(1, t)))
  const linger = Math.max(0, (since - ALABARDA.swingTime) / (ALABARDA.time - ALABARDA.swingTime))
  const direction = swing.angle ?? 0
  ctx.save()
  ctx.translate(x, y + ALABARDA.originY)
  ctx.rotate(direction)
  ctx.scale(swing.size, Math.cos(direction) < 0 ? -swing.size : swing.size)
  drawCleave(ctx, angle, 1 - linger, swing.spread)
  if (image.complete && image.naturalWidth && t < 1.4) {
    const height = (HALBERD_LENGTH * image.naturalHeight) / image.naturalWidth
    ctx.globalAlpha = fx * (t < 1 ? 1 : Math.max(0, 1 - (t - 1) / 0.4))
    ctx.rotate(angle)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, ALABARDA.radius + 6 - HALBERD_LENGTH, -height / 2, HALBERD_LENGTH, height)
  }
  ctx.restore()
}

/**
 * La alabarda antes del golpe: aparece levantada al comienzo del abanico, apuntando al blanco; se tensa hacia atrás y
 * brilla cada vez más hasta que barre.
 */
function drawHalberdWindup(ctx: CanvasRenderingContext2D, x: number, y: number, swing: Swing, age: number, image: HTMLImageElement) {
  if (!image.complete || !image.naturalWidth) return
  const k = Math.min(1, age / ALABARDA.windup)
  const direction = swing.angle ?? 0
  const height = (HALBERD_LENGTH * image.naturalHeight) / image.naturalWidth
  ctx.save()
  ctx.translate(x, y + ALABARDA.originY)
  ctx.rotate(direction)
  ctx.scale(swing.size, Math.cos(direction) < 0 ? -swing.size : swing.size)
  // Se echa hacia atrás de a poco (unos grados más allá del comienzo del barrido)
  ctx.rotate(toRadians((swing.spread !== undefined ? -swing.spread : ALABARDA.from) - 12 * ease(k)))
  ctx.globalAlpha = fx * Math.min(1, age / 0.2)
  ctx.imageSmoothingQuality = 'high'
  // Brillo que crece en la hoja
  if (k > 0.2) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const glow = ctx.createRadialGradient(ALABARDA.radius - 20, 0, 0, ALABARDA.radius - 20, 0, 34)
    glow.addColorStop(0, `rgba(255, 200, 110, ${0.55 * k})`)
    glow.addColorStop(1, 'rgba(255, 150, 60, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(ALABARDA.radius - 54, -34, 68, 68)
    ctx.restore()
  }
  ctx.drawImage(image, ALABARDA.radius + 6 - HALBERD_LENGTH, -height / 2, HALBERD_LENGTH, height)
  ctx.restore()
}

/** Colores del eco (ancho, color y opacidad de cada trazo): ámbar el de la Alabarda, dorado y más intenso el del rey */
const ECHO_COLORS = [[16, '255, 140, 50', 0.12], [7, '255, 200, 110', 0.4], [2.5, '255, 250, 225', 0.55]] as const
const REY_ECHO_COLORS = [[20, '255, 190, 60', 0.16], [9, '255, 225, 120', 0.45], [3, '255, 255, 235', 0.6]] as const

/** Lado del hacha en pantalla (la del verdugo es más grande); el área la agranda */
const AXE_SIZE = { hacha: 66, verdugo: 78 }

/** Hachas en el aire, girando */
function drawAxes(ctx: CanvasRenderingContext2D, axes: Axe[], sprites: Sprites) {
  for (const axe of axes) {
    const image = axe.weapon === 'verdugo' ? sprites.axeVerdugo : sprites.axe
    if (!image.complete || !image.naturalWidth) continue
    const base = axe.weapon === 'verdugo' ? VERDUGO.radius : HACHA.radius
    const size = AXE_SIZE[axe.weapon] * (axe.radius / base)
    ctx.save()
    ctx.translate(axe.x, axe.y)
    ctx.rotate(axe.angle)
    if (axe.weapon === 'verdugo' && !low) {
      ctx.shadowColor = 'rgba(255, 90, 40, 0.9)'
      ctx.shadowBlur = 14
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, -size / 2, -size / 2, size, size)
    ctx.restore()
  }
}

/** Lado de cada cuadro de la calavera en la hoja y en pantalla (el área la agranda), y a qué altura está el centro del cráneo */
const SKULL_FRAME = 144
const SKULL_SIZE = 74
const SKULL_CENTER_Y = 0.58

/** Largo de la pelota en pantalla (el área la agranda) */
const BALL_SIZE = 44

/** Guinda: gira en el aire hacia el lado al que va */
function drawBalls(ctx: CanvasRenderingContext2D, balls: Ball[], image: HTMLImageElement) {
  if (!balls.length || !image.complete || !image.naturalWidth) return
  for (const b of balls) {
    const length = BALL_SIZE * (b.radius / GUINDA.radius)
    const height = (length * image.naturalHeight) / image.naturalWidth
    ctx.save()
    ctx.globalAlpha = fx
    ctx.translate(b.x, b.y)
    ctx.rotate(b.age * GUINDA.spin * Math.PI * 2 * (b.vx < 0 ? -1 : 1))
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, -length / 2, -height / 2, length, height)
    ctx.restore()
  }
}

/** Calaveras: mastican mientras vuelan y miran hacia donde van (el fuego queda atrás); aparecen y se apagan de a poco */
function drawSkulls(ctx: CanvasRenderingContext2D, skulls: Skull[], plain: HTMLImageElement, coro: HTMLImageElement) {
  for (const s of skulls) {
    const sheet = s.coro ? coro : plain
    if (!sheet.complete || !sheet.naturalWidth) continue
    const shown = Math.min(1, s.age / CALAVERA.fade, (s.duration - s.age) / CALAVERA.fade)
    if (shown <= 0) continue
    const size = SKULL_SIZE * (s.radius / CALAVERA.radius) * (0.6 + 0.4 * shown)
    const frame = Math.floor(s.age * CALAVERA.fps) % CALAVERA.frames
    ctx.save()
    ctx.globalAlpha = fx * shown
    ctx.translate(s.x, s.y)
    if (s.vx > 0) ctx.scale(-1, 1)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(sheet, frame * SKULL_FRAME, 0, SKULL_FRAME, SKULL_FRAME, -size / 2, -size * SKULL_CENTER_Y, size, size)
    ctx.restore()
  }
}

/**
 * Eco de la alabarda: una onda de choque ámbar (un arco de anillo, abierto hacia el jugador) con una réplica más tenue
 * detrás; se enciende al salir y se apaga al final de su recorrido.
 */
/**
 * Eco de la Alabarda del rey: media onda dorada de 180°, ya doblada contra los bordes donde rebota (ver `reyEchoPoints`),
 * con una réplica tenue detrás; las partes que acaban de rebotar brillan más mientras tiemblan.
 */
function drawReyEcho(ctx: CanvasRenderingContext2D, echo: Echo, alpha: number) {
  ctx.save()
  if (!low) ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [back, strength] of low ? [[0, 1]] : [[18 * echo.size, 0.4], [0, 1]]) {
    const points = reyEchoPoints(echo, back)
    if (points.length < 2) continue
    for (const [width, color, a] of REY_ECHO_COLORS) {
      ctx.strokeStyle = `rgba(${color}, ${a * alpha * strength})`
      ctx.lineWidth = width * echo.size
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
      ctx.stroke()
    }
    // Chispas donde la onda rebota
    for (const q of points) {
      if (q.shake <= 0) continue
      ctx.fillStyle = `rgba(255, 240, 180, ${0.6 * q.shake * alpha * strength})`
      ctx.beginPath()
      ctx.arc(q.x, q.y, (4 + 6 * q.shake) * echo.size, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function drawEcho(ctx: CanvasRenderingContext2D, echo: Echo) {
  const travelled = echo.range - echo.left
  const alpha = Math.min(1, travelled / 30) * Math.min(1, echo.left / (echo.range * 0.4))
  if (alpha <= 0) return
  if (echo.rey) {
    drawReyEcho(ctx, echo, alpha)
    return
  }
  // Media circunferencia (180°) centrada donde salió, que se agranda al avanzar
  const bend = echoRadius(echo)
  const span = Math.PI / 2
  const ring = (back: number, strength: number) => {
    const colors = ECHO_COLORS
    for (const [width, color, a] of colors) {
      ctx.strokeStyle = `rgba(${color}, ${a * alpha * strength})`
      ctx.lineWidth = width * echo.size
      ctx.beginPath()
      ctx.arc(-bend, 0, Math.max(1, bend - back), -span, span)
      ctx.stroke()
    }
  }
  ctx.save()
  ctx.translate(echo.x, echo.y)
  ctx.rotate(echo.angle)
  ctx.lineCap = 'round'
  if (!low) {
    ctx.globalCompositeOperation = 'lighter'
    ring(16 * echo.size, 0.4)
  }
  ring(0, 1)
  ctx.restore()
}

/** Tamaño de un cuadro de las hojas del Pentagrama y de la Profecía sangrienta, y el diámetro del círculo dentro de cada cuadro */
const PENTA_FRAME = { width: 200, height: 250, circle: 150 }
const MOON_FRAME = { width: 167, height: 360, circle: 125 }

/** Lo que duran el destello y la onda que recorre la pantalla al borrar */
const ERASE_FLASH = 0.45

/**
 * Pentagrama o Profecía sangrienta activándose: la animación llena la pantalla, centrada en quien la lanzó. Se dibuja sumando luz
 * (`screen`) y algo transparente, así el mapa y los enemigos se siguen viendo debajo. Los cuadros se funden entre sí (si
 * no, a pocos cuadros por segundo se ve a saltos), aparece acercándose y, el Pentagrama, girando despacio; al borrar,
 * un destello rojo y una onda que sale de quien la lanzó hasta los bordes.
 */
function drawEraser(ctx: CanvasRenderingContext2D, game: Game, q: Player, moon: boolean, since: number, sheet: HTMLImageElement) {
  const { frames, fps, hitFrame } = moon ? LUNA : PENTAGRAMA
  const hitAt = hitFrame / fps
  const length = frames / fps
  if (since < 0 || since >= Math.max(length, hitAt + ERASE_FLASH)) return
  const view = game.player.view
  const reach = Math.hypot(view.width, view.height) / 2

  if (since < length && sheet.complete && sheet.naturalWidth) {
    const look = moon ? MOON_FRAME : PENTA_FRAME
    const position = Math.min(frames - 1, since * fps)
    const frame = Math.floor(position)
    const blend = position - frame
    // El círculo llena la pantalla (en pantallas anchas, casi todo el ancho); aparece acercándose
    const grow = 0.82 + 0.18 * ease(Math.min(1, since / (length * 0.35)))
    const scale = (Math.max(view.height * 1.15, view.width * 0.75) / look.circle) * grow
    const w = look.width * scale
    const h = look.height * scale
    const fade = Math.min(1, (length - since) / (length * 0.25))
    ctx.save()
    ctx.translate(q.x, q.y)
    if (!moon) ctx.rotate(since * 0.5)
    ctx.globalCompositeOperation = 'screen'
    ctx.imageSmoothingQuality = 'high'
    const drawFrame = (index: number, alpha: number) => {
      if (alpha <= 0.01 || index >= frames) return
      ctx.globalAlpha = 0.78 * fade * alpha
      ctx.drawImage(sheet, index * look.width, 0, look.width, look.height, -w / 2, -h / 2, w, h)
    }
    drawFrame(frame, 1 - blend)
    drawFrame(frame + 1, blend)
    ctx.restore()
  }

  // Al borrar: destello rojo que se apaga y una onda que llega a los bordes
  const after = since - hitAt
  if (after >= 0 && after < ERASE_FLASH) {
    const k = after / ERASE_FLASH
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    const flash = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, reach)
    flash.addColorStop(0, `rgba(255, 120, 110, ${0.5 * (1 - k)})`)
    flash.addColorStop(1, `rgba(170, 20, 30, ${0.28 * (1 - k)})`)
    ctx.fillStyle = flash
    ctx.fillRect(view.x, view.y, view.width, view.height)
    ctx.globalCompositeOperation = 'lighter'
    const r = reach * ease(k)
    for (const [width, alpha] of [[26, 0.25], [8, 0.7]] as const) {
      ctx.strokeStyle = `rgba(255, 90, 80, ${alpha * (1 - k)})`
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(q.x, q.y, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
  }
}

/**
 * Destello al mejorar un arma: un anillo de luz que se abre desde los pies del jugador y el arma que sube sobre su
 * cabeza, apuntando hacia arriba, brillando y apagándose. `since` son los segundos desde que se eligió la mejora.
 */
function drawLevelFlash(ctx: CanvasRenderingContext2D, x: number, y: number, weapon: WeaponId, since: number, sprites: Sprites) {
  const t = since / LEVEL_FLASH_TIME
  if (t < 0 || t >= 1) return
  ctx.save()
  ctx.translate(x, y)

  // Anillo en el suelo: una elipse aplastada que se abre rápido y se apaga; detrás de él, otro más tenue
  ctx.save()
  ctx.translate(0, PLAYER_FEET - 4)
  ctx.scale(1, 0.38)
  for (const [delay, strength] of [[0, 1], [0.12, 0.55]]) {
    const k = Math.min(1, Math.max(0, t - delay) / 0.75)
    if (k <= 0 || k >= 1) continue
    ctx.lineWidth = 6 * (1 - k) + 1
    ctx.strokeStyle = `rgba(255, 226, 150, ${(1 - k) * strength})`
    ctx.beginPath()
    ctx.arc(0, 0, 14 + 66 * ease(k), 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  // Arma que sube: aparece rápido, se queda y se apaga al final
  // El rayo y el sigilo no tienen un arma que dibujar: sube su ícono
  const icon = weapon === 'coro' ? sprites.coroIcon : weapon === 'juramento' ? sprites.juramentoIcon : weapon === 'averno' ? sprites.avernoIcon : weapon === 'camino' ? sprites.trailIcon : weapon === 'guinda' ? sprites.ballIcon : weapon === 'calavera' ? sprites.skullIcon : weapon === 'hacha' ? sprites.axe : weapon === 'verdugo' ? sprites.axeVerdugo : weapon === 'rayo' ? sprites.rayoIcon : weapon === 'sigilo' ? sprites.sigilIcon : weapon === 'antorcha' ? sprites.torchIcon : weapon === 'pentagrama' ? sprites.pentagramIcon : weapon === 'luna' ? sprites.moonIcon : weapon === 'espinas' ? sprites.thornsIcon : isOrbital(weapon) ? sprites.orbs[weapon] : null
  const drawn: Partial<Record<WeaponId, HTMLImageElement>> = { arco: sprites.arrow, kunai: sprites.kunai, alabarda: sprites.halberd, rey: sprites.halberdRey, compuesto: sprites.arrowCompuesto, gemelos: sprites.kunaiGemelos, vampirica: sprites.swordVampirica, tormenta: sprites.tormentaIcon }
  const image = icon ?? drawn[weapon] ?? sprites.sword
  if (image.complete && image.naturalWidth) {
    const length = weapon === 'arco' || weapon === 'compuesto' ? 62 : weapon === 'kunai' || weapon === 'gemelos' || weapon === 'tormenta' || icon ? 44 : weapon === 'alabarda' || weapon === 'rey' ? 70 : 56
    const height = (length * image.naturalHeight) / image.naturalWidth
    const alpha = Math.min(1, t / 0.15) * Math.min(1, (1 - t) / 0.35)
    // Arranca justo arriba de la barra de vida (la cabeza está a PLAYER_HEIGHT - PLAYER_FEET sobre el centro) y sube
    ctx.translate(0, -(PLAYER_HEIGHT - PLAYER_FEET) - 18 - length / 2 - 22 * ease(Math.min(1, t / 0.6)))
    // Las armas vienen acostadas y se paran; el ícono ya está derecho
    if (!icon) ctx.rotate(-Math.PI / 2)
    ctx.imageSmoothingQuality = 'high'
    ctx.globalAlpha = alpha
    if (!low) {
      ctx.shadowColor = 'rgba(255, 226, 150, 1)'
      ctx.shadowBlur = 18
    }
    ctx.drawImage(image, -length / 2, -height / 2, length, height)
    // Segunda pasada que suma luz sobre el dibujo: es lo que lo hace "brillar"
    ctx.shadowBlur = 0
    ctx.globalAlpha = alpha * 0.55
    if (!low) ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(image, -length / 2, -height / 2, length, height)
  }
  ctx.restore()
}

/** Sombra suave en el piso: despega al personaje del suelo. */
function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, 0.38)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 24)
  gradient.addColorStop(0, 'rgba(10, 14, 8, 0.5)')
  gradient.addColorStop(0.6, 'rgba(10, 14, 8, 0.32)')
  gradient.addColorStop(1, 'rgba(10, 14, 8, 0)')
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(0, 0, 24, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** La hoja escalada del enemigo; la arma la primera vez que hace falta (cuando la imagen ya cargó). */
function enemySheet(sprites: Sprites, kind: EnemyKind): EnemySheet | null {
  const cached = sprites.enemySheets[kind]
  if (cached) return cached
  const image = { ghost: sprites.ghost, cuervo: sprites.raven, zombie: sprites.zombie, esqueleto: sprites.skeleton, cerco: sprites.skeleton, sepulturero: sprites.boss, rey: sprites.king }[kind]
  if (!image.complete || !image.naturalWidth) return null
  return (sprites.enemySheets[kind] = buildEnemySheet(image, kind, sprites.dpr))
}

/** `numbers`: los números de daño (se apagan en Configuración → Otros); el destello de los críticos se ve siempre */
/** Calidad visual baja: sin brillos sumados ni desenfoques, menos partículas, números y estela (ver `draw`) */
let low = false

/** Opacidad de las armas que se están dibujando (ver `effectAlpha`) */
let fx = 1

/** Cuanta más área, más transparentes las armas (desde el 150 % y hasta un 35 %); las de los compañeros, todavía más */
function effectAlpha(p: Player, ally: boolean): number {
  const area = passiveBonus(withShop(p)).size * (1 + growthAt(p.character, p.level).area)
  const alpha = Math.max(0.35, Math.min(1, Math.sqrt(1.5 / area)))
  return ally ? alpha * (0.5 + 0.5 * alpha) : alpha
}

export function draw(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites, numbers = true, lowQuality = false): void {
  low = lowQuality
  const { dpr } = sprites
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  // Todo lo que sigue se dibuja en coordenadas del mapa; la cámara se redondea a píxeles de pantalla para que no tiemble
  const view = game.player.view
  const camX = Math.round(view.x * dpr) / dpr
  const camY = Math.round(view.y * dpr) / dpr
  ctx.translate(-camX, -camY)
  drawGround(ctx, sprites.ground, camX, camY, view.width, view.height)
  const players = game.players

  // Camino infernal y fuego de las antorchas, en el suelo
  for (const q of players) drawFlames(ctx, q.trail[0]?.averno ? sprites.fireAverno : sprites.fire, q.trail, game.clock, dpr, effectAlpha(q, q !== game.player))
  for (const q of players) drawFires(ctx, sprites.fire, q.fires, game.clock, dpr, low, effectAlpha(q, q !== game.player))

  // Suelo santificado, debajo de todo lo que camina
  for (const q of players) {
    for (const weapon of q.weapons) {
      if (weapon.sigil) drawSigil(ctx, weapon.sigil.juramento ? sprites.sigilJuramento : sprites.sigil, weapon.sigil, q.x, q.y, game.clock, dpr, effectAlpha(q, q !== game.player))
    }
  }

  // Signos de pregunta: flotan un poco sobre su sombra
  const cs = sprites.chest.width / dpr
  for (const chest of game.chests) {
    if (chest.x < camX - cs || chest.x > camX + view.width + cs || chest.y < camY - cs || chest.y > camY + view.height + cs) continue
    drawShadow(ctx, chest.x, chest.y + 20)
    const bob = Math.sin(game.clock * 3 + chest.x) * 3
    ctx.drawImage(sprites.chest, chest.x - cs / 2, chest.y - cs / 2 - 8 + bob, cs, cs)
  }

  // Gemas de experiencia, por debajo de los enemigos
  const gems = game.gems
  const gw = sprites.gem.width / dpr
  const rw = gw * RED_GEM_SCALE
  const gemLeft = camX - gw
  const gemRight = camX + view.width + gw
  const gemTop = camY - gw
  const gemBottom = camY + view.height + gw
  for (let i = 0; i < gems.length; i++) {
    const gem = gems[i]
    if (gem.x < gemLeft || gem.x > gemRight || gem.y < gemTop || gem.y > gemBottom) continue
    if (gem.red) ctx.drawImage(sprites.redGem, gem.x - rw / 2, gem.y - rw / 2, rw, rw)
    else ctx.drawImage(sprites.gem, gem.x - gw / 2, gem.y - gw / 2, gw, gw)
  }

  // Manzanas, imanes y monedas: flotando apenas (las monedas, más chicas)
  const pickups = [
    [sprites.apple, game.apples, APPLE_SIZE],
    [sprites.magnet, game.magnets, APPLE_SIZE],
    [sprites.coin, game.coins, COIN_SIZE],
  ] as const
  for (const [image, list, size] of pickups) {
    if (!image.complete || !image.naturalWidth) continue
    for (const a of list) {
      if (a.x < gemLeft - 20 || a.x > gemRight + 20 || a.y < gemTop - 20 || a.y > gemBottom + 20) continue
      drawShadow(ctx, a.x, a.y + size * 0.4)
      const bob = Math.sin(game.clock * 3 + a.x) * 2
      ctx.drawImage(image, a.x - size / 2, a.y - size / 2 - size * 0.2 + bob, size, size)
    }
  }

  // Enemigos: cuerpos y después sus barras de vida
  const enemies = game.enemies
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  // Solo se dibujan los que asoman en pantalla (los de afuera no se ven y cuestan lo mismo)
  const left = camX - 110
  const right = camX + view.width + 110
  const top = camY - 60
  const bottom = camY + view.height + 180
  // Cuadros de caminata del zombi: su velocidad crece parejo con los minutos, así que lo caminado (en "segundos a velocidad
  // inicial") es t + a·t²/2; la animación avanza a ese ritmo y nunca salta
  const accel = ENEMY_SPEED_PER_MINUTE / 60 / ENEMY_SPEED
  const walkTime = (game.clock + (accel * game.clock * game.clock) / 2) * ENEMY_FPS.zombie
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    if (e.x < left || e.x > right || e.y < top || e.y > bottom) continue
    const sheet = enemySheet(sprites, e.kind)
    if (!sheet) continue
    const look = ENEMY_LOOKS[e.kind]
    const source = game.clock - e.hurtAt < ENEMY_HURT_TIME ? sheet.hurt : sheet.normal
    const g = sheet.gutter / dpr
    const cw = sheet.cellWidth / dpr
    const ch = sheet.cellHeight / dpr
    // Las hojas miran a la derecha: si el jugador que persigue está a la izquierda se espejan
    const mirror = chasedX(players, e.x, e.y) < e.x ? -1 : 1
    if (e.kind === 'zombie') {
      // Zombi: la animación va al ritmo de lo que camina (acelera con los minutos, como su velocidad), cada cuadro se
      // centra (la hoja tiene el cuerpo corrido unos px en algunos cuadros) y, en cada paso, baja un poco y se bambolea
      const cycle = walkTime + e.phase * ENEMY_FRAMES
      const frame = Math.floor(cycle) % ENEMY_FRAMES
      const step = (cycle / ENEMY_FRAMES) * Math.PI * 2 // dos pasos por vuelta
      const lean = 0.045 * Math.sin(step * 2)
      const bob = 1.6 * Math.abs(Math.sin(step))
      const cos = Math.cos(lean) * dpr
      const sin = Math.sin(lean) * dpr
      ctx.setTransform(mirror * cos, mirror * sin, -sin, cos, (e.x - camX) * dpr, (e.y + look.feet + bob - camY) * dpr)
      const shift = (ZOMBIE_SHIFT[frame] * look.width) / look.frameWidth
      ctx.drawImage(source, frame * sheet.cellWidth, 0, sheet.cellWidth, sheet.cellHeight, -look.width / 2 - g - shift, -look.height - g, cw, ch)
      continue
    }
    // El cerco está parado: siempre el primer cuadro
    const frame = e.kind === 'cerco' ? 0 : Math.floor(game.clock * ENEMY_FPS[e.kind] + e.phase * framesOf(e.kind)) % framesOf(e.kind)
    ctx.setTransform(mirror * dpr, 0, 0, dpr, (e.x - camX) * dpr, (e.y + look.feet - camY) * dpr)
    if (isBoss(e.kind)) {
      // Al jefe le pegan sin parar: el rojo va suave, si no quedaría todo el tiempo teñido
      ctx.drawImage(sheet.normal, frame * sheet.cellWidth, 0, sheet.cellWidth, sheet.cellHeight, -look.width / 2 - g, -look.height - g, cw, ch)
      if (source === sheet.normal) continue
      ctx.globalAlpha = 0.3
    }
    ctx.drawImage(source, frame * sheet.cellWidth, 0, sheet.cellWidth, sheet.cellHeight, -look.width / 2 - g, -look.height - g, cw, ch)
    ctx.globalAlpha = 1
  }
  // Recién muertos: quedan un instante en rojo y se apagan
  for (const d of game.dying) {
    if (d.x < left || d.x > right || d.y < top || d.y > bottom) continue
    if (game.clock - d.at >= DEATH_TIME) continue
    const sheet = enemySheet(sprites, d.kind)
    if (!sheet) continue
    const look = ENEMY_LOOKS[d.kind]
    const frame = d.kind === 'cerco' ? 0 : Math.floor(d.at * ENEMY_FPS[d.kind] + d.phase * framesOf(d.kind)) % framesOf(d.kind)
    const g = sheet.gutter / dpr
    const flip = chasedX(players, d.x, d.y) < d.x ? -dpr : dpr
    ctx.setTransform(flip, 0, 0, dpr, (d.x - camX) * dpr, (d.y + look.feet - camY) * dpr)
    ctx.globalAlpha = Math.max(0, 1 - (game.clock - d.at) / DEATH_TIME)
    ctx.drawImage(sheet.hurt, frame * sheet.cellWidth, 0, sheet.cellWidth, sheet.cellHeight, -look.width / 2 - g, -look.height - g, sheet.cellWidth / dpr, sheet.cellHeight / dpr)
  }
  ctx.globalAlpha = 1
  ctx.restore()
  drawBursts(ctx, game, left, right, top, bottom)
  // Barras de vida (los cuervos, de un solo golpe, no llevan)
  const bars: typeof enemies = []
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    // (el cerco, solo si ya le pegaron)
    if (!isBoss(e.kind) && (e.kind !== 'cerco' || e.hp < e.maxHp) && e.maxHp > 1 && e.x > left && e.x < right && e.y > top && e.y < bottom) bars.push(e)
  }
  ctx.fillStyle = '#1c1412'
  for (let i = 0; i < bars.length; i++) ctx.fillRect(bars[i].x - 18, bars[i].y + ENEMY_BAR_Y, 36, 6)
  ctx.fillStyle = '#c9c1b4'
  for (let i = 0; i < bars.length; i++) ctx.fillRect(bars[i].x - 17, bars[i].y + ENEMY_BAR_Y + 1, 34, 4)
  ctx.fillStyle = '#d8323a'
  for (let i = 0; i < bars.length; i++) ctx.fillRect(bars[i].x - 17, bars[i].y + ENEMY_BAR_Y + 1, (34 * Math.max(0, bars[i].hp)) / bars[i].maxHp, 4)
  for (const e of enemies) {
    if (!isBoss(e.kind)) continue
    const { y, width, height } = e.kind === 'rey' ? KING_BAR : BOSS_BAR
    ctx.fillStyle = '#1c1412'
    ctx.fillRect(e.x - width / 2 - 2, e.y + y - 2, width + 4, height + 4)
    ctx.fillStyle = '#4a3d38'
    ctx.fillRect(e.x - width / 2, e.y + y, width, height)
    ctx.fillStyle = '#d8323a'
    ctx.fillRect(e.x - width / 2, e.y + y, (width * Math.max(0, e.hp)) / e.maxHp, height)
  }

  // Flechas en vuelo, giradas hacia donde van (las del Arco compuesto, con su propio dibujo)
  const arrow = sprites.arrow
  const strong = sprites.arrowCompuesto
  if (arrow.complete && arrow.naturalWidth) {
    const plainHeight = (ARROW_LENGTH * arrow.naturalHeight) / arrow.naturalWidth
    const plain = (sprites.arrowLit ??= outlinedArrow(arrow, plainHeight, dpr))
    const strongReady = strong.complete && strong.naturalWidth > 0
    const strongHeight = strongReady ? (ARROW_LENGTH * strong.naturalHeight) / strong.naturalWidth : plainHeight
    const strongLit = strongReady ? (sprites.arrowCompuestoLit ??= outlinedArrow(strong, strongHeight, dpr)) : plain
    for (const q of players) for (const d of q.projectiles) {
      const lit = d.compuesto ? strongLit : plain
      const dh = d.compuesto ? strongHeight : plainHeight
      ctx.save()
      ctx.translate(d.x, d.y)
      ctx.rotate(d.angle)
      ctx.drawImage(lit, -ARROW_LENGTH / 2 - ARROW_OUTLINE, -dh / 2 - ARROW_OUTLINE, ARROW_LENGTH + ARROW_OUTLINE * 2, dh + ARROW_OUTLINE * 2)
      ctx.restore()
    }
  }

  // Kunais en vuelo, girados hacia donde van (al volver, el mismo dibujo apunta hacia el jugador)
  for (const q of players) for (const k of q.kunais) {
    const twin = k.weapon === 'gemelos'
    const image = twin ? sprites.kunaiGemelos : sprites.kunai
    if (!image.complete || !image.naturalWidth) continue
    const length = twin ? GEMELOS.length : KUNAI_LENGTH
    const kh = (length * image.naturalHeight) / image.naturalWidth
    ctx.save()
    ctx.translate(k.x, k.y)
    ctx.rotate(k.angle)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, -length / 2, -kh / 2, length, kh)
    ctx.restore()
  }

  for (const q of players) {
    fx = effectAlpha(q, q !== game.player)
    ctx.globalAlpha = fx
    drawOrbits(ctx, game, q, sprites)
    for (const weapon of q.weapons) {
      if (weapon.id === 'tajo') for (const swing of weapon.swings) drawSlash(ctx, q.x, q.y, swing.facing, game.clock - swing.at, sprites.sword, swing.size ?? 1)
      if (weapon.id === 'vampirica') for (const swing of weapon.swings) drawSlash(ctx, q.x, q.y, swing.facing, game.clock - swing.at, sprites.swordVampirica, swing.size ?? 1, true, !!swing.full)
      if (weapon.id === 'alabarda') for (const swing of weapon.swings) drawHalberd(ctx, q.x, q.y, swing, game.clock - swing.at, sprites.halberd)
      if (weapon.id === 'rey') for (const swing of weapon.swings) drawHalberd(ctx, q.x, q.y, swing, game.clock - swing.at, sprites.halberdRey)
    }
    for (const echo of q.echoes) drawEcho(ctx, echo)
    drawAxes(ctx, q.axes, sprites)
    drawBalls(ctx, q.balls, sprites.ball)
    drawSkulls(ctx, q.skulls, sprites.skull, sprites.skullCoro)
    // El Pentagrama y la Profecía no dependen del área: se ven igual siempre
    ctx.globalAlpha = 1
    for (const weapon of q.weapons) {
      if (weapon.id === 'pentagrama') drawEraser(ctx, game, q, false, game.clock - weapon.firedAt, sprites.pentagram)
      if (weapon.id === 'luna') drawEraser(ctx, game, q, true, game.clock - weapon.firedAt, sprites.moon)
    }
    ctx.globalAlpha = fx
    for (const strike of q.strikes) {
      const sheet = strike.storm ? sprites.tormenta : sprites.rayo
      if (!sheet.complete || !sheet.naturalWidth) continue
      if (strike.storm) drawStorm(ctx, strike, game.clock, sheet)
      else drawStrike(ctx, strike, game.clock, sheet)
    }
    ctx.globalAlpha = 1
    drawTorches(ctx, sprites.torch, q.torches, game.clock)
    for (const flash of q.flashes) drawLevelFlash(ctx, q.x, q.y, flash.weapon, game.clock - flash.at, sprites)
  }
  // Jugadores por encima de las armas, así siempre se ven; el de esta pantalla al final
  ctx.globalAlpha = 1
  drawMerchant(ctx, game, sprites, camX, camY)
  for (const q of players) if (q !== game.player) drawPlayer(ctx, game, sprites, q, sprites.others[q.id] ?? null, camX, camY, true)
  drawPlayer(ctx, game, sprites, game.player, sprites.player, camX, camY, false)
  drawHits(ctx, game, camX, camY, view.width, view.height, numbers, dpr)
  // Marcas de los jugadores en el campo, un poco más arriba del lugar marcado
  for (const m of game.marks) drawMarkSign(ctx, m.x, m.y - 14, game.clock - m.at, 1.3)
}

/** La Criatura: camina por los bordes, saluda con un globo y, de cerca, muestra con qué tecla hablarle. Al irse se desvanece. */
function drawMerchant(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites, camX: number, camY: number): void {
  const m = game.merchant
  const sheet = sprites.merchant
  const view = game.player.view
  if (!m || !sheet.complete || !sheet.naturalWidth) return
  if (m.x < camX - 200 || m.x > camX + view.width + 200 || m.y < camY - 120 || m.y > camY + view.height + 120) return
  const { dpr } = sprites
  const x = camX + Math.round((m.x - view.x) * dpr) / dpr
  const y = camY + Math.round((m.y - view.y) * dpr) / dpr
  const gone = Math.max(0, m.gone)
  ctx.save()
  ctx.globalAlpha = 1 - gone
  drawShadow(ctx, x, y + PLAYER_FEET - 2)
  ctx.save()
  ctx.translate(x, y + PLAYER_FEET - gone * 14)
  ctx.scale(m.facing, 1)
  ctx.imageSmoothingQuality = 'high'
  const frame = m.moving ? 1 + (Math.floor(game.clock * WALK_FPS * 0.7) % WALK_FRAMES) : 0
  ctx.drawImage(sheet, frame * FRAME_WIDTH, 0, FRAME_WIDTH, FRAME_HEIGHT, -MERCHANT_AXIS, -PLAYER_HEIGHT, PLAYER_WIDTH, PLAYER_HEIGHT)
  ctx.restore()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (m.greet > 0 && m.gone < 0) {
    // Globo: aparece y se va de a poco
    ctx.globalAlpha = Math.min(1, m.greet / 0.4)
    ctx.font = `16px 'Crimson Pro', Georgia, serif`
    const text = 'Otro padre ausente.'
    const w = ctx.measureText(text).width + 22
    const top = y + PLAYER_FEET - PLAYER_HEIGHT - 40
    ctx.beginPath()
    ctx.roundRect(x - w / 2, top, w, 26, 7)
    ctx.moveTo(x - 6, top + 26)
    ctx.lineTo(x, top + 34)
    ctx.lineTo(x + 6, top + 26)
    ctx.fillStyle = 'rgba(246, 234, 208, 0.96)'
    ctx.fill()
    ctx.fillStyle = '#241c18'
    ctx.fillText(text, x, top + 14)
  }
  const p = game.player
  if (m.gone < 0 && !m.shopper && !p.down && Math.hypot(p.x - m.x, p.y - m.y) <= TALK_RADIUS) {
    ctx.globalAlpha = 1
    ctx.font = `13px Cinzel, 'Times New Roman', serif`
    ctx.lineWidth = 4
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.fillStyle = '#ffd36a'
    ctx.strokeText('E · Hablar', x, y + PLAYER_FEET + 16)
    ctx.fillText('E · Hablar', x, y + PLAYER_FEET + 16)
  }
  ctx.restore()
}

/** Partículas de cada muerte: cuántas, y su color según el enemigo (sangre, ectoplasma, plumas) */
const BURST_COUNT = 10
const BURST_COUNT_LOW = 4
const BURST_COLORS: Record<EnemyKind, string[]> = {
  zombie: ['150, 24, 24', '96, 14, 14', '120, 140, 70'],
  ghost: ['190, 215, 255', '140, 170, 240', '235, 245, 255'],
  cuervo: ['34, 28, 40', '60, 52, 70', '140, 20, 24'],
  esqueleto: ['226, 214, 184', '168, 152, 120', '96, 70, 46'],
  cerco: ['226, 214, 184', '168, 152, 120', '96, 70, 46'],
  sepulturero: ['150, 24, 24', '96, 14, 14', '120, 140, 70'],
  rey: ['226, 214, 184', '201, 156, 62', '120, 18, 28'],
}

/**
 * Enemigos que mueren: revientan en partículas que salen hacia afuera, caen un poco y se apagan. Salen siempre igual para
 * el mismo muerto (se calculan de su fase y de dónde murió), así no hace falta guardarlas ni mandarlas por la red.
 */
/** Los colores de cada estallido ya armados (armar el texto rgba de cada partícula en cada cuadro pesaba con muchas muertes) */
const burstFills = new Map<string, string[]>()
const burstFill = (kind: EnemyKind) => {
  let fills = burstFills.get(kind)
  if (!fills) burstFills.set(kind, (fills = BURST_COLORS[kind].map((c) => `rgb(${c})`)))
  return fills
}

function drawBursts(ctx: CanvasRenderingContext2D, game: Game, left: number, right: number, top: number, bottom: number) {
  ctx.save()
  for (const d of game.dying) {
    if (d.x < left || d.x > right || d.y < top || d.y > bottom) continue
    const age = game.clock - d.at
    if (age < 0 || age >= BURST_TIME) continue
    const k = age / BURST_TIME
    const colors = burstFill(d.kind)
    ctx.globalAlpha = 1 - k
    const seed = d.phase * 977 + d.x * 0.13 + d.y * 0.29
    const cy = d.y - ENEMY_HEAD * 0.5
    const count = low ? BURST_COUNT_LOW : BURST_COUNT
    for (let i = 0; i < count; i++) {
      const r1 = fract(Math.sin(seed + i * 12.9898) * 43758.5453)
      const r2 = fract(Math.sin(seed + i * 78.233) * 24634.6345)
      const angle = (i / count) * Math.PI * 2 + r1 * 0.9
      const speed = 70 + r2 * 110
      const out = speed * age * (1 - k * 0.45)
      const x = d.x + Math.cos(angle) * out
      const y = cy + Math.sin(angle) * out * 0.75 + 120 * age * age
      const size = (2 + r1 * 2.5) * (1 - k * 0.6)
      ctx.fillStyle = colors[i % colors.length]
      ctx.fillRect(x - size / 2, y - size / 2, size, size)
    }
  }
  ctx.restore()
}

const fract = (v: number) => v - Math.floor(v)
/** Cuántos números de daño se dibujan como mucho (los más nuevos) */
const MAX_NUMBERS = 100
const MAX_NUMBERS_LOW = 40
/** Cada número ya dibujado (con su borde), para no volver a armar el texto en cada cuadro */
const numberSprites = new Map<string, { canvas: HTMLCanvasElement; width: number; height: number }>()
const NUMBER_SPRITES_MAX = 1000

function numberSprite(amount: number, crit: boolean, dpr: number) {
  // Lo que se ve: con un decimal por debajo de 10, entero desde ahí (ver `formatHit`)
  const shown = amount < 10 ? Math.round(amount * 10) / 10 : Math.round(amount)
  const key = `${crit ? 'c' : 'n'}${dpr}|${shown}`
  const cached = numberSprites.get(key)
  if (cached) return cached
  const text = formatHit(amount)
  if (numberSprites.size >= NUMBER_SPRITES_MAX) numberSprites.clear()
  const font = `700 ${crit ? 19 : 14}px Georgia, serif`
  const canvas = document.createElement('canvas')
  let c = canvas.getContext('2d')!
  c.font = font
  // Ancho del texto más el borde (3 px) y un poco de aire
  const width = Math.ceil(c.measureText(text).width) + 6
  const height = Math.ceil((crit ? 19 : 14) * 1.5)
  canvas.width = Math.ceil(width * dpr)
  canvas.height = Math.ceil(height * dpr)
  c = canvas.getContext('2d')!
  c.scale(dpr, dpr)
  c.font = font
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  c.lineWidth = 3
  c.strokeStyle = 'rgba(0, 0, 0, 0.85)'
  c.strokeText(text, width / 2, height / 2)
  c.fillStyle = crit ? '#ffcf4a' : '#f6ead0'
  c.fillText(text, width / 2, height / 2)
  const sprite = { canvas, width, height }
  numberSprites.set(key, sprite)
  return sprite
}
const CRIT_FLASH_TIME = 0.18
const formatHit = (n: number) => (n < 10 ? n.toLocaleString('es-AR', { maximumFractionDigits: 1 }) : Math.round(n).toLocaleString('es-AR'))

/**
 * Golpes recientes: el destello de cada crítico (una estrella dorada que se abre y se apaga) y, si están prendidos, los
 * números de daño, que suben y se apagan; los críticos, más grandes y dorados.
 */
function drawHits(ctx: CanvasRenderingContext2D, game: Game, camX: number, camY: number, width: number, height: number, numbers: boolean, dpr: number) {
  const hits = game.hits
  if (!hits.length) return
  ctx.save()
  // Destellos de crítico
  if (!low) ctx.globalCompositeOperation = 'lighter'
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i]
    const age = game.clock - h.at
    if (age >= CRIT_FLASH_TIME) break
    if (!h.crit || age < 0 || h.x < camX - 40 || h.x > camX + width + 40 || h.y < camY - 40 || h.y > camY + height + 40) continue
    const k = age / CRIT_FLASH_TIME
    const r = 10 + 22 * k
    ctx.globalAlpha = 1 - k
    ctx.fillStyle = 'rgba(255, 220, 120, 0.9)'
    ctx.beginPath()
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4 + h.at * 7
      const len = j % 2 === 0 ? r : r * 0.32
      ctx.lineTo(h.x + Math.cos(a) * len, h.y + Math.sin(a) * len)
    }
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 240, 0.9)'
    ctx.beginPath()
    ctx.arc(h.x, h.y, 5 * (1 - k), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
  if (numbers) {
    let drawn = 0
    const most = low ? MAX_NUMBERS_LOW : MAX_NUMBERS
    for (let i = hits.length - 1; i >= 0 && drawn < most; i--) {
      const h = hits[i]
      const age = game.clock - h.at
      if (age >= HIT_TIME) break
      if (age < 0 || h.x < camX - 40 || h.x > camX + width + 40 || h.y < camY - 40 || h.y > camY + height + 40) continue
      drawn++
      const k = age / HIT_TIME
      const rise = 30 * (1 - (1 - k) ** 2)
      const jitter = ((h.at * 1000 + h.amount) % 17) - 8
      const pop = h.crit ? 1 + 0.35 * Math.max(0, 1 - age / 0.12) : 1
      ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4
      const sprite = numberSprite(h.amount, h.crit, dpr)
      const w = sprite.width * pop
      const ht = sprite.height * pop
      ctx.drawImage(sprite.canvas, h.x + jitter - w / 2, h.y - rise - ht / 2, w, ht)
    }
  }
  ctx.restore()
}

/** Lado de la manzana en pantalla */
const APPLE_SIZE = 30
/** Lado de la moneda en pantalla */
const COIN_SIZE = 20
/** Lo que mide el dibujo de cada orbe respecto de su radio de golpe (el Sol y el Eclipse tienen rayos alrededor) */
const ORB_ART: Record<OrbitalId, number> = { sol: 3.2, lunar: 3.1, eclipse: 3.2 }

/** Transparencia de los orbes (se ve un poco el suelo y los enemigos a través) */
const ORB_ALPHA = 0.82
/** Estela de cada orbe: su color, cuánto de la órbita cubre detrás (radianes) y en cuántos tramos se apaga */
const ORB_TRAIL: Record<OrbitalId, { color: string; length: number }> = {
  sol: { color: '255, 176, 64', length: 0.9 },
  lunar: { color: '190, 214, 255', length: 1.1 },
  eclipse: { color: '255, 120, 40', length: 1 },
}
const TRAIL_STEPS = 14
const TRAIL_STEPS_LOW = 5

/**
 * Sol, Luna y Eclipse girando alrededor del jugador: crecen al salir y se achican al terminar la vuelta. Cada uno deja
 * detrás un haz finísimo de su color que se apaga a lo largo de la órbita, y gira sobre sí mismo (la Luna se mece).
 */
function drawOrbits(ctx: CanvasRenderingContext2D, game: Game, p: Player, sprites: Sprites) {
  for (const weapon of p.weapons) {
    const orbit = weapon.orbit
    if (!orbit || !isOrbital(weapon.id)) continue
    const age = game.clock - weapon.firedAt
    const scale = orbScale(orbit, age)
    if (scale <= 0) continue
    const image = sprites.orbs[weapon.id]
    if (!image.complete || !image.naturalWidth) continue
    const id = weapon.id
    const side = orbit.size * ORB_ART[id] * scale
    const cx = p.x
    const cy = p.y + ORBIT_OFFSET_Y
    const trail = ORB_TRAIL[id]
    // La estela va hacia atrás del sentido de giro
    const back = -Math.sign(orbit.speed) * trail.length * (low ? 0.5 : 1)
    const steps = low ? TRAIL_STEPS_LOW : TRAIL_STEPS
    const turn = id === 'lunar' ? Math.sin(age * 2.2) * 0.25 : age * ORBITALS[id].spin
    for (let i = 0; i < orbit.count; i++) {
      const head = age * orbit.speed + (i * Math.PI * 2) / orbit.count
      // Haz: tramos de arco cada vez más finos y apagados
      ctx.save()
      if (!low) ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps
        const t1 = (k + 1) / steps
        const fade = 1 - t0
        ctx.strokeStyle = `rgba(${trail.color}, ${0.55 * fade * fade * scale})`
        ctx.lineWidth = (2.2 * fade + 0.4) * scale
        ctx.beginPath()
        const a0 = head + back * t0
        const a1 = head + back * t1
        ctx.arc(cx, cy, orbit.radius, Math.min(a0, a1), Math.max(a0, a1))
        ctx.stroke()
      }
      ctx.restore()
      // El orbe, un poco transparente
      const at = orbPosition(orbit, i, age)
      ctx.save()
      ctx.globalAlpha = fx * ORB_ALPHA
      ctx.imageSmoothingQuality = 'high'
      ctx.translate(cx + at.x, cy + at.y)
      if (turn) ctx.rotate(turn)
      ctx.drawImage(image, -side / 2, -side / 2, side, side)
      ctx.restore()
    }
  }
}

/** X del jugador en pie más cercano (al que persigue un enemigo), para saber hacia dónde mira */
function chasedX(players: Player[], x: number, y: number): number {
  let best = players[0].x
  let bestDistance = Infinity
  for (const p of players) {
    if (p.down) continue
    const d = (p.x - x) ** 2 + (p.y - y) ** 2
    if (d < bestDistance) {
      bestDistance = d
      best = p.x
    }
  }
  return best
}

/**
 * Un jugador: sombra, barra de vida (si está caído, la barra dorada de cuánto lleva de revivir) y sprite. Los compañeros
 * llevan su nombre arriba; el de esta pantalla no (lo muestra el HUD). Caído, se ve medio transparente.
 */
function drawPlayer(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites, p: Player, sheet: HTMLCanvasElement | null, camX: number, camY: number, named: boolean): void {
  const { dpr } = sprites
  const view = game.player.view
  // El personaje y su barra se ajustan a la misma grilla de píxeles que la cámara: si no, tiemblan al caminar en diagonal
  const px = camX + Math.round((p.x - view.x) * dpr) / dpr
  const py = camY + Math.round((p.y - view.y) * dpr) / dpr
  drawShadow(ctx, px, py + PLAYER_FEET - 2)
  const barY = py + PLAYER_FEET - PLAYER_HEIGHT - 8
  ctx.fillStyle = '#263b2a'
  ctx.fillRect(px - 26, barY, 52, 7)
  ctx.fillStyle = '#c9c1b4'
  ctx.fillRect(px - 25, barY + 1, 50, 5)
  const fill = Math.max(0, Math.min(50, p.down ? 50 * p.revive : (50 * p.health) / maxHealth(p)))
  if (fill > 0) {
    const g = ctx.createLinearGradient(px - 25, 0, px - 25 + fill, 0)
    g.addColorStop(0, p.down ? '#b8862b' : '#218447')
    g.addColorStop(1, p.down ? '#ffd36a' : '#57c76f')
    ctx.fillStyle = g
    ctx.fillRect(px - 25, barY + 1, fill, 5)
  }
  if (named) {
    // Igual que el nombre propio (`.game-player-identity` en styles.css): oscuro con un halo blanco
    ctx.save()
    ctx.font = `13px Cinzel, 'Times New Roman', serif`
    ctx.textAlign = 'center'
    ctx.fillStyle = '#241c18'
    if (low) {
      // Sin desenfoque: un borde blanco hace de halo
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeText(p.name, px, py - 58)
      ctx.fillText(p.name, px, py - 58)
    } else {
      ctx.shadowColor = '#fff'
      ctx.shadowBlur = 5
      ctx.fillText(p.name, px, py - 58)
      ctx.shadowBlur = 2
      ctx.shadowOffsetY = 1
      ctx.fillText(p.name, px, py - 58)
    }
    ctx.restore()
  }

  if (!sheet) return
  const frame = p.moving ? 1 + (Math.floor(game.clock * WALK_FPS) % WALK_FRAMES) : 0
  ctx.save()
  ctx.translate(px, py + PLAYER_FEET)
  ctx.scale(p.facing, 1)
  ctx.imageSmoothingQuality = 'high'
  if (p.down) ctx.globalAlpha = 0.45
  // Recién resucitado (Tumba bendita): parpadea mientras no recibe daño
  else if (game.clock < p.shieldUntil) ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(game.clock * 14))
  ctx.drawImage(sheet, frame * FRAME_WIDTH, 0, FRAME_WIDTH, FRAME_HEIGHT, -PLAYER_AXIS, -PLAYER_HEIGHT, PLAYER_WIDTH, PLAYER_HEIGHT)
  // Golpe recibido: el personaje entero se pone rojo y se va aclarando
  const hurt = (game.clock - p.hurtAt) / PLAYER_HURT_TIME
  if (!p.down && hurt >= 0 && hurt < 1) {
    let red = sprites.playerHurt.get(sheet)
    if (!red) {
      red = tintRed(sheet, sheet.width, sheet.height)
      sprites.playerHurt.set(sheet, red)
    }
    ctx.globalAlpha = 1 - hurt * hurt
    ctx.drawImage(red, frame * FRAME_WIDTH, 0, FRAME_WIDTH, FRAME_HEIGHT, -PLAYER_AXIS, -PLAYER_HEIGHT, PLAYER_WIDTH, PLAYER_HEIGHT)
  }
  ctx.restore()
}

/** Color de los compañeros en el minimapa y el mapa grande */
const TEAMMATE_COLOR = '#6ab8ff'
/** Color de la Criatura en el minimapa */
const MERCHANT_COLOR = '#c06bff'

/** El minimapa redondo muestra alrededor del jugador hasta esta cantidad de anchos de pantalla hacia cada lado */
const MINIMAP_REACH = 2.6

/**
 * Minimapa redondo, centrado en el jugador: enemigos en rojo, signos de pregunta en dorado y un recuadro con lo que se ve
 * en pantalla. Los signos que quedan fuera del círculo se marcan en el borde, en la dirección en que están.
 * `size` es su diámetro en CSS.
 */
/** Manzanas e imanes en el minimapa: su mismo dibujo, a este tamaño (px) */
const MINI_PICKUP = 10
const MINI_APPLE = typeof Image === 'undefined' ? ({} as HTMLImageElement) : Object.assign(new Image(), { src: '/game/manzana.png' })
const MINI_MAGNET = typeof Image === 'undefined' ? ({} as HTMLImageElement) : Object.assign(new Image(), { src: '/game/icons/iman.png' })

export function drawMinimap(ctx: CanvasRenderingContext2D, game: Game, size: number, dpr: number, square = false): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, size, size)
  const r = size / 2
  const p = game.player
  const view = p.view
  const scale = r / (view.width * MINIMAP_REACH)
  ctx.save()
  ctx.beginPath()
  // Redondo de fábrica; cuadrado si se eligió en Move anything (el redondeo de las esquinas lo pone el CSS)
  if (square) ctx.rect(0, 0, size, size)
  else ctx.arc(r, r, r - 1, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(24, 30, 20, 0.8)'
  ctx.fill()
  ctx.clip()
  // Bordes del mapa
  ctx.strokeStyle = 'rgba(246, 234, 208, 0.3)'
  ctx.lineWidth = 1
  ctx.strokeRect(r - p.x * scale, r - p.y * scale, game.worldWidth * scale, game.worldHeight * scale)
  // Lo que se ve en pantalla
  ctx.strokeStyle = 'rgba(246, 234, 208, 0.5)'
  ctx.strokeRect(r + (view.x - p.x) * scale, r + (view.y - p.y) * scale, view.width * scale, view.height * scale)
  ctx.fillStyle = '#e0343c'
  const enemies = game.enemies
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(r + (enemies[i].x - p.x) * scale - 1, r + (enemies[i].y - p.y) * scale - 1, 2, 2)
  // El jefe, más grande y dorado
  ctx.fillStyle = '#f2b84b'
  for (const e of enemies) if (isBoss(e.kind)) ctx.fillRect(r + (e.x - p.x) * scale - 3, r + (e.y - p.y) * scale - 3, 6, 6)
  ctx.restore()
  // Manzanas e imanes: su dibujo chiquito, en su lugar (afuera, pegados al borde y más tenues)
  for (const [image, list] of [[MINI_APPLE, game.apples], [MINI_MAGNET, game.magnets]] as const) {
    if (!image.complete || !image.naturalWidth) continue
    for (const item of list) {
      let dx = (item.x - p.x) * scale
      let dy = (item.y - p.y) * scale
      const d = Math.hypot(dx, dy)
      const inside = d <= r - 6
      if (!inside) {
        dx *= (r - 6) / d
        dy *= (r - 6) / d
      }
      ctx.globalAlpha = inside ? 1 : 0.6
      ctx.drawImage(image, r + dx - MINI_PICKUP / 2, r + dy - MINI_PICKUP / 2, MINI_PICKUP, MINI_PICKUP)
    }
  }
  ctx.globalAlpha = 1
  // Signos de pregunta: adentro, en su lugar; afuera, pegados al borde
  ctx.fillStyle = '#ffd36a'
  ctx.strokeStyle = '#3a2410'
  ctx.lineWidth = 1
  for (const chest of game.chests) {
    let dx = (chest.x - p.x) * scale
    let dy = (chest.y - p.y) * scale
    const d = Math.hypot(dx, dy)
    const inside = d <= r - 6
    if (!inside) {
      dx *= (r - 6) / d
      dy *= (r - 6) / d
    }
    ctx.globalAlpha = inside ? 1 : 0.75
    ctx.beginPath()
    ctx.arc(r + dx, r + dy, inside ? 4 : 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  // La Criatura, en violeta: solo si está dentro de lo que muestra el minimapa (hay que encontrarla)
  const m = game.merchant
  if (m && m.gone < 0) {
    const dx = (m.x - p.x) * scale
    const dy = (m.y - p.y) * scale
    if (Math.hypot(dx, dy) <= r - 6) {
      ctx.fillStyle = MERCHANT_COLOR
      ctx.strokeStyle = '#000000'
      ctx.beginPath()
      ctx.arc(r + dx, r + dy, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }
  // Compañeros, en celeste (pegados al borde si quedan lejos)
  ctx.fillStyle = TEAMMATE_COLOR
  ctx.strokeStyle = '#000000'
  for (const q of game.players) {
    if (q === p) continue
    let dx = (q.x - p.x) * scale
    let dy = (q.y - p.y) * scale
    const d = Math.hypot(dx, dy)
    if (d > r - 6) {
      dx *= (r - 6) / d
      dy *= (r - 6) / d
    }
    ctx.globalAlpha = q.down ? 0.5 : 1
    ctx.beginPath()
    ctx.arc(r + dx, r + dy, 3.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#000000'
  ctx.beginPath()
  ctx.arc(r, r, 3.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  // Marcas de los jugadores: si quedan fuera, en el borde, apuntando hacia donde están
  for (const m of game.marks) {
    let mx = r + (m.x - p.x) * scale
    let my = r + (m.y - p.y) * scale
    const dx = mx - r
    const dy = my - r
    const limit = r - 9
    const far = square ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy)
    if (far > limit) {
      mx = r + (dx / far) * limit
      my = r + (dy / far) * limit
    }
    drawMarkSign(ctx, mx, my, game.clock - m.at, 0.75)
  }
  // Aro (o marco, si es cuadrado)
  ctx.beginPath()
  if (square) ctx.rect(1, 1, size - 2, size - 2)
  else ctx.arc(r, r, r - 1, 0, Math.PI * 2)
  ctx.strokeStyle = 'rgba(200, 170, 110, 0.8)'
  ctx.lineWidth = 2
  ctx.stroke()
}

/** El lugar del mapa que se ve en el punto (`mx`, `my`) del minimapa de lado `size` */
export function minimapToWorld(game: Game, size: number, mx: number, my: number): { x: number; y: number } {
  const r = size / 2
  const p = game.player
  const scale = r / (p.view.width * MINIMAP_REACH)
  return { x: p.x + (mx - r) / scale, y: p.y + (my - r) / scale }
}

/**
 * Signo de exclamación dorado de una marca (como los pings del minimapa de WoW): aparece con un salto y suelta ondas que se
 * abren; se apaga al final de `MARK_TIME`. `size`: 1 en el campo, menos en el minimapa.
 */
function drawMarkSign(ctx: CanvasRenderingContext2D, x: number, y: number, age: number, size: number) {
  if (age < 0 || age >= MARK_TIME) return
  const fade = age > MARK_TIME - 0.6 ? (MARK_TIME - age) / 0.6 : 1
  ctx.save()
  ctx.translate(x, y)
  // Ondas: una cada 0,8 s, las primeras dos más fuertes
  for (let k = 0; k < 2; k++) {
    const t = ((age + k * 0.4) % 0.8) / 0.8
    ctx.strokeStyle = `rgba(255, 210, 90, ${(1 - t) * 0.8 * fade})`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, (6 + 22 * t) * size, 0, Math.PI * 2)
    ctx.stroke()
  }
  const pop = 1 + 0.5 * Math.max(0, 1 - age / 0.2)
  ctx.scale(size * pop, size * pop)
  ctx.globalAlpha = fade
  ctx.fillStyle = '#1a1210'
  ctx.beginPath()
  ctx.arc(0, 0, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffd25a'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = '#ffd25a'
  ctx.fillRect(-1.8, -6.5, 3.6, 8)
  ctx.beginPath()
  ctx.arc(0, 5, 1.9, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/**
 * Mapa grande (mientras se mantiene Tab): el mundo entero dentro de un lienzo de `width` × `height` píxeles de pantalla,
 * con los enemigos, los signos de pregunta y el jugador.
 */
export function drawBigMap(ctx: CanvasRenderingContext2D, game: Game, width: number, height: number, dpr: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const scale = Math.min(width / game.worldWidth, height / game.worldHeight)
  const ox = (width - game.worldWidth * scale) / 2
  const oy = (height - game.worldHeight * scale) / 2
  ctx.fillStyle = 'rgba(24, 30, 20, 0.85)'
  ctx.fillRect(ox, oy, game.worldWidth * scale, game.worldHeight * scale)
  ctx.strokeStyle = 'rgba(200, 170, 110, 0.8)'
  ctx.lineWidth = 2
  ctx.strokeRect(ox, oy, game.worldWidth * scale, game.worldHeight * scale)
  // Lo que se ve en pantalla
  ctx.strokeStyle = 'rgba(246, 234, 208, 0.5)'
  ctx.lineWidth = 1
  const view = game.player.view
  ctx.strokeRect(ox + view.x * scale, oy + view.y * scale, view.width * scale, view.height * scale)
  ctx.fillStyle = '#e0343c'
  const enemies = game.enemies
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(ox + enemies[i].x * scale - 1.5, oy + enemies[i].y * scale - 1.5, 3, 3)
  ctx.fillStyle = '#ffd36a'
  ctx.strokeStyle = '#3a2410'
  for (const chest of game.chests) {
    ctx.beginPath()
    ctx.arc(ox + chest.x * scale, oy + chest.y * scale, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.strokeStyle = '#000000'
  for (const q of game.players) {
    if (q === game.player) continue
    ctx.fillStyle = TEAMMATE_COLOR
    ctx.globalAlpha = q.down ? 0.5 : 1
    ctx.beginPath()
    ctx.arc(ox + q.x * scale, oy + q.y * scale, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(ox + game.player.x * scale, oy + game.player.y * scale, 4.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  // Marcas (rueda o Alt + clic): también en el mapa grande
  for (const m of game.marks) drawMarkSign(ctx, ox + m.x * scale, oy + m.y * scale, game.clock - m.at, 0.75)
}

/** Lugar del mundo que está en (mx, my) del mapa grande de `width` × `height` (la inversa de `drawBigMap`). */
export function bigMapToWorld(game: Game, width: number, height: number, mx: number, my: number): { x: number; y: number } {
  const scale = Math.min(width / game.worldWidth, height / game.worldHeight)
  const ox = (width - game.worldWidth * scale) / 2
  const oy = (height - game.worldHeight * scale) / 2
  return { x: (mx - ox) / scale, y: (my - oy) / scale }
}

/** La gema roja se dibuja más grande, para que se note que vale por muchas */
const RED_GEM_SCALE = 1.5

/** Gema de experiencia: rombo de un color con una cara más clara */
function makeGem(dpr: number, dark: string, light: string): HTMLCanvasElement {
  return makeSprite(14 + PAD * 2, dpr, (ctx) => {
    const c = PAD + 7
    ctx.shadowColor = 'rgba(0, 0, 0, 0.3)'
    ctx.shadowBlur = 3 * dpr
    ctx.shadowOffsetY = 1 * dpr
    ctx.fillStyle = dark
    ctx.beginPath()
    ctx.moveTo(c, c - 7)
    ctx.lineTo(c + 5, c)
    ctx.lineTo(c, c + 7)
    ctx.lineTo(c - 5, c)
    ctx.closePath()
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = light
    ctx.beginPath()
    ctx.moveTo(c, c - 5)
    ctx.lineTo(c + 3, c - 1)
    ctx.lineTo(c, c + 1)
    ctx.lineTo(c - 3, c - 1)
    ctx.closePath()
    ctx.fill()
  })
}
