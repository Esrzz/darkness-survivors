import { drain, newDrain, type Drain } from '../lib/drain'
import { Batch, type Cell } from './batch'
import { createGround, drawGround, type Ground } from './ground'
import { MAP_RULES, MAPS, type MapId } from './maps'
import { BEER, growthAt } from './characters'
import { LAYOUTS, groupsIn, rocksIn } from './obstacles'
import type { Footing } from './outline'
import { depthAt, pondsIn, shoreOf, type Pond } from './ponds'
import { bonusOf, PASSIVES, WEAPONS, type PassiveId } from './upgrades'
import { drawSigil } from './sigil'
import { drawFires, drawTorches, drawFlames } from './torch'
import { CHEST_PICKUP, isBoss, overWater, BURST_TIME, DEATH_TIME, HIT_TIME, MARK_TIME, SAY_TIME, SAYINGS, maxHealth, PLAYER_HURT_TIME, type EnemyKind, type Game, type Player, drinkingFor, drunkLeft, radiusOf, ENEMY_SPEED, ENEMY_SPEED_PER_MINUTE, HUNTER, ELITE, ROOTS, shotAt, DROWNED, faded, FEET, FIND_OPEN, FIND_TIME, masteryFind, WAIL, type Enemy } from './engine'
import { TALK_RADIUS } from './merchant'
import { actionLabel } from '../lib/gamepad'
import { touchInUse } from '../lib/touch'
import { DRINK_PAD, DRINK_WIDTH, drinkFrame, drinkSheetOf, FRAME_HEIGHT, FRAME_WIDTH, WALK_FRAMES } from './sprite'
import { bananaAt, type Blast, BLAST_TIME, PLATANO, ENEMY_HEAD, ALABARDA, HACHA, VERDUGO, reyEchoPoints, echoRadius, type Axe, CALAVERA, GUINDA, type Ball, type Skull, isOrbital, LEVEL_FLASH_TIME, LUNA, ORBIT_OFFSET_Y, ORBITALS, orbPosition, orbScale, PENTAGRAMA, RAYO, SLASH, GEMELOS, stormFrame, type Echo, type OrbitalId, type Strike, type Swing, type WeaponId } from './weapons'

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
  arbol: { frameWidth: 227, frameHeight: 300, width: 200, height: 264, feet: 62, frames: 12 },
  // Cazador: 8 cuadros de caminata y 4 del disparo (levanta el arco, tensa, tensión máxima y suelta)
  cazador: { frameWidth: 208, frameHeight: 240, width: 75, height: 87, feet: 30, frames: 12 },
  // Ahogado: 12 cuadros de caminata y 8 saliendo del agua (estira una mano, asoma y sale); lo que está hundido se recorta al dibujar
  ahogado: { frameWidth: 226, frameHeight: 292, width: 80, height: 103.4, feet: 31, frames: 20 },
  // La Llorona: 10 cuadros flotando y 7 del grito (2 tapándose la cara, 2 levantándola y 3 gritando)
  llorona: { frameWidth: 278, frameHeight: 300, width: 222, height: 240, feet: 58, frames: 17 },
}
const DROWNED_WALK = 12
const DROWNED_RISE = 8
/** Ahogado en el agua: hasta dónde se hunde lejos de la orilla (px), a cuánto de ella ya está así, y cuánto queda bajo el agua al empezar a salir */
const DROWNED_DEPTH = { deep: 34, shore: 60, start: 88 }
/** El agua que lo rodea: 6 cuadros, arriba el charco y las ondas (van atrás) y abajo la espuma (va adelante). `line`: su altura en el dibujo */
const DROWNED_WATER = { frameWidth: 300, frameHeight: 104, width: 98, height: 34, frames: 6, fps: 8, line: 22 }
const LLORONA_FLOAT = 10
/** Cuántos cuadros del principio de la hoja son su caminata */
const walkFrames = (kind: EnemyKind): number => (kind === 'cazador' ? HUNTER_WALK : kind === 'ahogado' ? DROWNED_WALK : kind === 'llorona' ? LLORONA_FLOAT : framesOf(kind))
const HUNTER_WALK = 8
const framesOf = (kind: EnemyKind): number => ENEMY_LOOKS[kind].frames ?? ENEMY_FRAMES
/** Corrimiento del cuerpo del zombi en cada cuadro de su hoja (px de la hoja): se descuenta para que no tiemble */
const ZOMBIE_SHIFT = [0, 0, 0, 2.3, 0.9, 1.7, 2.2, 2.9, 4.4, 2.6, 0]

/** Cuadros por segundo de cada enemigo: el cuervo aletea rápido; el zombi arrastra los pies */
const ENEMY_FPS: Record<EnemyKind, number> = { zombie: 9, ghost: 9, cuervo: 17, esqueleto: 8, sepulturero: 5, cerco: 0, rey: 6, cazador: 9, arbol: 7, ahogado: 15, llorona: 8 }
/** Altura de la barra de vida de un enemigo, arriba de su cabeza (que queda a unos 44 px sobre el centro de colisión) */
const ENEMY_BAR_Y = -49
/** Aura y barra de los élites */
const ELITE_COLOR = '255, 176, 48'
const ELITE_SPARKS = 6
/** La del jefe: más grande, arriba de la lápida */
const BOSS_BAR = { y: -186, width: 150, height: 10 }
/** La del Rey esqueleto, arriba de la corona */
const KING_BAR = { y: -208, width: 190, height: 12 }
/** La del Árbol maldito, arriba de las ramas */
const TREE_BAR = { y: -218, width: 200, height: 12 }
/** La de La Llorona, arriba de la cabeza */
const WEEPER_BAR = { y: -200, width: 200, height: 12 }

export interface Sprites {
  dpr: number
  /** Hojas de animación de los enemigos */
  zombie: HTMLImageElement
  ghost: HTMLImageElement
  raven: HTMLImageElement
  skeleton: HTMLImageElement
  boss: HTMLImageElement
  king: HTMLImageElement
  tree: HTMLImageElement
  hunter: HTMLImageElement
  /** Flecha del cazador (punta a la derecha) y raíces del Árbol maldito: 4 cuadros cuadrados (grietas, brotan, altas, marchitas) */
  drowned: HTMLImageElement
  drownedWater: HTMLImageElement
  weeper: HTMLImageElement
  wisp: HTMLImageElement
  curse: HTMLImageElement
  roots: HTMLImageElement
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
  banana: HTMLImageElement
  bananaIcon: HTMLImageElement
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
  /** Lo que se dibuja de a cientos va junto (ver `Batch`) */
  batch: Batch
  /** El jugador teñido de rojo (para el golpe), armado a partir de `player` */
  playerHurt: Map<HTMLCanvasElement, HTMLCanvasElement>
  /** El signo de pregunta del suelo, ya dibujado */
  chest: HTMLCanvasElement
  /** La flecha con su contorno claro, armada una vez al cargar */
  /** Evoluciones: flecha del Arco compuesto (y con contorno), kunai gemelo, Espada vampírica (horizontales, punta a la
   * derecha), hoja de la Tormenta magnética (12 cuadros en fila, con el suelo a la misma altura) y su ícono */
  arrowCompuesto: HTMLImageElement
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
 * Cuadros de un enemigo en la hoja de la tanda (ver `Batch`), escalados una sola vez al tamaño con que se dibujan y con un
 * margen vacío alrededor: así se copian 1:1 y el suavizado no arrastra bordes del cuadro vecino.
 */
const SHEET_GUTTER = 3

/** Un dibujo que se baja recién cuando hace falta (`wake`): los pesados que no aparecen al empezar */
const later = (src: string): HTMLImageElement => {
  const image = new Image()
  image.dataset.src = src
  return image
}
const wake = (image: HTMLImageElement): HTMLImageElement => {
  const { src } = image.dataset
  if (src) {
    delete image.dataset.src
    image.src = src
  }
  return image
}
/** Cuánto se espera para bajar los dibujos pesados que van a hacer falta más adelante en ese mapa (ms) */
const WAKE_AFTER = 5000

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

function buildEnemyFrames(batch: Batch, image: HTMLImageElement, kind: EnemyKind): Cell[] {
  const look = ENEMY_LOOKS[kind]
  const g = SHEET_GUTTER
  return Array.from({ length: framesOf(kind) }, (_, i) =>
    batch.cell(`${kind}${i}`, look.width + g * 2, look.height + g * 2, (ctx) => ctx.drawImage(image, i * look.frameWidth, 0, look.frameWidth, look.frameHeight, g, g, look.width, look.height)),
  )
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
  const zombie = wake(later('/game/zombie-cartoon.webp'))
  const ghost = later('/game/ghost.webp')
  const raven = wake(later('/game/raven.webp'))
  const skeleton = later('/game/esqueleto.webp')
  const boss = later('/game/sepulturero.webp')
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
  const kunai = later('/game/kunai.webp')
  const rayo = new Image()
  rayo.src = '/game/rayo.png'
  const torch = new Image()
  torch.src = '/game/antorcha/vuelo.png'
  const fire = later('/game/antorcha/fuego.webp')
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
    banana: image('/game/platano.png'),
    bananaIcon: image('/game/icons/platano.png'),
    ballIcon: image('/game/icons/guinda.png'),
    skullIcon: image('/game/icons/calavera.png'),
    merchant: later('/game/criatura.png'),
    king: later('/game/rey-esqueleto.webp'),
    tree: later('/game/arbol-maldito.webp'),
    hunter: later('/game/cazador-maldito.webp'),
    drowned: later('/game/ahogado.webp'),
    drownedWater: later('/game/ahogado-agua.webp'),
    weeper: later('/game/llorona.webp'),
    wisp: later('/game/maps/5/fatuo.webp'),
    curse: later('/game/flecha-maldita.png'),
    roots: later('/game/raices.webp'),
    trailIcon: image('/game/icons/camino.png'),
    skullCoro: image('/game/calavera-coro.png'),
    coroIcon: image('/game/icons/coro.png'),
    sigilJuramento: image('/game/spells/juramento.webp'),
    juramentoIcon: image('/game/icons/juramento.png'),
    fireAverno: later('/game/antorcha/fuego-averno.webp'),
    avernoIcon: image('/game/icons/averno.png'),
  }
  const rules = MAP_RULES[map]
  const soon = [skeleton, kunai, fire, boss, ...(rules.enemies.includes('ghost') ? [ghost] : []), ...(rules.enemies.includes('rey') ? [evolved.king] : []), ...(rules.enemies.includes('cazador') ? [evolved.hunter, evolved.curse] : []), ...(rules.enemies.includes('arbol') ? [evolved.tree, evolved.roots] : []), ...(rules.enemies.includes('ahogado') ? [evolved.drowned, evolved.drownedWater, evolved.weeper, evolved.wisp] : []), ...(rules.merchant ? [evolved.merchant] : [])]
  window.setTimeout(() => soon.forEach(wake), WAKE_AFTER)
  return { ...evolved, dpr, zombie, ghost, raven, skeleton, boss, gem, redGem, arrow, kunai, rayo, rayoIcon, sigil, sigilIcon, thornsIcon, orbs, apple, magnet, coin, torch, fire, torchIcon, player: null, others: {}, sword, halberd, pentagram, moon, pentagramIcon, moonIcon, ground: createGround(map, MAPS[map], dpr), batch: new Batch(dpr), playerHurt: new Map(), chest: makeChest(dpr) }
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
function drawStrike(batch: Batch, strike: Strike, clock: number, sheet: HTMLImageElement) {
  const frame = Math.min(RAYO.frames - 1, Math.floor((clock - strike.at) * RAYO.fps))
  if (frame < 0) return
  const scale = strike.radius / RAYO_SCALE_RADIUS
  const art = sheetCell(batch, 'rayo', sheet, frame, RAYO_FRAME_WIDTH, RAYO_FRAME_HEIGHT)
  batch.rect(art, strike.x - (RAYO_FRAME_WIDTH * scale) / 2, strike.y + RAYO_FEET - RAYO_GROUND * scale, RAYO_FRAME_WIDTH * scale, RAYO_FRAME_HEIGHT * scale, fx)
}

/** Un cuadro de una hoja, tal cual (un píxel de la hoja original por cada uno de la tanda) */
function sheetCell(batch: Batch, name: string, sheet: HTMLImageElement, frame: number, width: number, height: number): Cell {
  const w = width / batch.scale
  const h = height / batch.scale
  return batch.cell(`${name}${frame}`, w, h, (c) => c.drawImage(sheet, frame * width, 0, width, height, 0, 0, w, h))
}
/** Hoja de la Tormenta magnética: cuadros de 288 × 336, con el suelo (donde cae) a 236 del borde de arriba */
const STORM_FRAME_WIDTH = 288
const STORM_FRAME_HEIGHT = 336
const STORM_GROUND = 236
/** Radio de golpe al que corresponde el dibujo a escala 1 (el estallido mide unos 266 px de ancho) */
const STORM_SCALE_RADIUS = 83

function drawStorm(batch: Batch, strike: Strike, clock: number, sheet: HTMLImageElement) {
  const frame = stormFrame(clock - strike.at)
  if (frame < 0) return
  const scale = strike.radius / STORM_SCALE_RADIUS
  const art = sheetCell(batch, 'tormenta', sheet, frame, STORM_FRAME_WIDTH, STORM_FRAME_HEIGHT)
  batch.rect(art, strike.x - (STORM_FRAME_WIDTH * scale) / 2, strike.y + RAYO_FEET - STORM_GROUND * scale, STORM_FRAME_WIDTH * scale, STORM_FRAME_HEIGHT * scale, fx)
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
 * azul acero y un brillo blanco en el borde de afuera. Se dibuja sumando luz para que brille sobre el pasto.
 */
/** Colores del halo (resplandor, filo y borde): el de la espada, azul acero; el de la Espada vampírica, de sangre */
const TRAIL_STEEL = ['120, 150, 230', '150, 175, 235', '255, 255, 255']
const TRAIL_BLOOD = ['200, 20, 30', '235, 50, 50', '255, 190, 180']

/** De las medidas propias de un golpe (hacia la derecha, desde el jugador) al mapa */
type Place = (x: number, y: number) => { x: number; y: number }

/** Una cinta de color liso con los bordes suaves (medio ancho 1 = el dibujo entero; el color ocupa la mitad) */
const strokeCell = (batch: Batch, color: string): Cell =>
  batch.cell(`trazo-${color}`, 8, 16, (c) => {
    c.fillStyle = `rgb(${color})`
    c.fillRect(0, 1, 8, 14)
  })
/** Lo que agranda el medio ancho de `strokeCell` para que el color mida lo pedido */
const STROKE_EDGE = 16 / 14

function drawTrail(batch: Batch, place: Place, size: number, head: number, t: number, fade: number, radius = SLASH.radius, from = SLASH.from, colors = TRAIL_STEEL) {
  const tail = Math.max(toRadians(from - 8), head - toRadians(150))
  if (head - tail < 0.02) return
  const outer = radius + 2
  const steps = 40
  // La luz crece de la cola a la punta, medida sobre la recta que las une
  const ax = Math.cos(tail)
  const ay = Math.sin(tail)
  const bx = Math.cos(head) - ax
  const by = Math.sin(head) - ay
  const chord = bx * bx + by * by || 1
  const crescent = (thickness: number, color: string, alpha: number) => {
    const half: number[] = []
    const light: number[] = []
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const k = i / steps
      const a = tail + (head - tail) * k
      // Grosor en forma de media luna: fino en la cola, máximo justo antes de la punta
      const shape = Math.sin(Math.min(1, k * 1.08) * Math.PI * 0.5) ** 1.6
      half.push((thickness * shape) / 2)
      const along = Math.max(0, Math.min(1, ((Math.cos(a) - ax) * bx + (Math.sin(a) - ay) * by) / chord))
      light.push(alpha * (along < 0.5 ? along * 0.9 : 0.45 + (along - 0.5) * 1.1))
      const r = outer - half[i]
      return place(Math.cos(a) * r, Math.sin(a) * r)
    })
    // La luz se suma para que brille; el halo de sangre no (sumado al pasto verde, el rojo se vuelve amarillo)
    batch.ribbon(strokeCell(batch, color), points, (i) => half[i] * size * STROKE_EDGE, (i) => ((light[i] + light[i + 1]) / 2) * fx, colors === TRAIL_BLOOD ? 0 : 1)
  }
  // Mientras barre, la media luna crece; al terminar se ensancha un poco al apagarse
  const grow = t < 1 ? 1 : 1 + 0.25 * (t - 1)
  crescent(34 * grow, colors[0], 0.28 * fade) // resplandor
  crescent(18 * grow, colors[1], 0.75 * fade) // filo
  crescent(7, colors[2], 0.95 * fade) // brillo del borde
}

/** La espada barre el abanico dejando un halo de luz; la espada se va con el barrido y el halo se apaga un poco después. */
function drawSlash(batch: Batch, x: number, y: number, facing: 1 | -1, since: number, sword: HTMLImageElement, size = 1, blood = false, full = false) {
  // Un golpe de la cadena que todavía no se dio (o, en red, que se dibuja un instante antes) no se ve
  if (since < 0 || since >= SLASH.time) return
  const t = since / SWING_TIME // 0..1 mientras barre; más de 1 cuando ya terminó
  // La vuelta entera (Espada vampírica) gira alrededor del jugador
  const turn = full ? 360 : SLASH.to - SLASH.from
  const angle = toRadians(SLASH.from + turn * ease(Math.min(1, t)))
  const linger = Math.max(0, (since - SWING_TIME) / (SLASH.time - SWING_TIME))
  const ox = x + (full ? 0 : SLASH.originX * facing)
  const oy = y + SLASH.originY
  drawTrail(batch, (px, py) => ({ x: ox + px * facing * size, y: oy + py * size }), size, angle, t, 1 - linger, SLASH.radius, SLASH.from, blood ? TRAIL_BLOOD : TRAIL_STEEL)
  if (sword.complete && sword.naturalWidth && t < 1.35) {
    const { art, width, height } = bladeCell(batch, sword, SWORD_LENGTH, size)
    const alpha = fx * (t < 1 ? 1 : Math.max(0, 1 - (t - 1) / 0.35))
    batch.sprite(art, ox, oy, Math.cos(angle), Math.sin(angle) * facing, facing, (SLASH.radius - SWORD_LENGTH) * size - 1, -height / 2, width, height, alpha)
  }
}

/** El arma acostada, a `length` × `size` de largo y con un píxel de aire alrededor */
function bladeCell(batch: Batch, image: HTMLImageElement, length: number, size: number): { art: Cell; width: number; height: number } {
  const long = Math.round(length * size)
  const thick = (long * image.naturalHeight) / image.naturalWidth
  return { art: batch.cell(`${image.src}${long}`, long + 2, thick + 2, (c) => c.drawImage(image, 1, 1, long, thick)), width: long + 2, height: thick + 2 }
}

/** Largo de la alabarda al barrer (el doble que la espada, como su alcance) */
const HALBERD_LENGTH = 168

/**
 * Golpe pesado de la alabarda: en vez de la media luna fina del tajo, un abanico lleno que se va llenando detrás de la
 * hoja, de luz ámbar que se apaga hacia el centro, con un filo dorado en el borde de afuera. `head` es el ángulo de la hoja.
 */
function drawCleave(batch: Batch, place: Place, size: number, flipped: boolean, head: number, fade: number, spread?: number) {
  const from = toRadians(spread !== undefined ? -spread : ALABARDA.from)
  if (head - from < 0.02 || fade <= 0) return
  const outer = ALABARDA.radius
  const inner = outer * 0.35
  // Espejado, la cinta se recorre al revés: así el lado de adentro del dibujo sigue quedando adentro
  const steps = 24
  const arc = (r: number) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = from + ((head - from) * (flipped ? steps - i : i)) / steps
      return place(Math.cos(a) * r, Math.sin(a) * r)
    })
  // Abanico: la luz crece hacia el borde de afuera
  const fan = batch.cell('abanico', 8, 128, (c) => {
    const glow = c.createLinearGradient(0, 0, 0, 128)
    glow.addColorStop(0, 'rgba(255, 150, 60, 0)')
    glow.addColorStop(0.7, 'rgba(255, 150, 60, 0.16)')
    glow.addColorStop(1, 'rgba(255, 190, 90, 0.42)')
    c.fillStyle = glow
    c.fillRect(0, 0, 8, 127)
  })
  batch.ribbon(fan, arc((outer + inner) / 2), () => ((outer - inner) / 2) * size, () => fade * fx, 1)
  // Filo: más grueso y brillante cerca de la hoja
  const near = (i: number) => (flipped ? steps - i : i) / steps
  batch.ribbon(strokeCell(batch, '255, 225, 150'), arc(outer - 3), (i) => (1 + 3 * near(i)) * size * STROKE_EDGE, (i) => 0.85 * fade * near(flipped ? i : i + 1) * fx, 1)
}

/**
 * Barrido de la alabarda: hacia donde mira el jugador (girado a ese ángulo). Hacia la izquierda se espeja para que barra de
 * arriba hacia abajo, igual que hacia la derecha.
 */
function drawHalberd(batch: Batch, x: number, y: number, swing: Swing, since: number, image: HTMLImageElement) {
  if (since < -ALABARDA.windup || since >= ALABARDA.time) return
  if (since < 0) {
    drawHalberdWindup(batch, x, y, swing, since + ALABARDA.windup, image)
    return
  }
  const t = since / ALABARDA.swingTime
  const from = swing.spread !== undefined ? -swing.spread : ALABARDA.from
  const to = swing.spread !== undefined ? swing.spread : ALABARDA.to
  const angle = toRadians(from + (to - from) * ease(Math.min(1, t)))
  const linger = Math.max(0, (since - ALABARDA.swingTime) / (ALABARDA.time - ALABARDA.swingTime))
  const direction = swing.angle ?? 0
  const flipped = Math.cos(direction) < 0
  const cos = Math.cos(direction) * swing.size
  const sin = Math.sin(direction) * swing.size
  const cy = y + ALABARDA.originY
  const place: Place = (px, py) => {
    const side = flipped ? -py : py
    return { x: x + px * cos - side * sin, y: cy + px * sin + side * cos }
  }
  drawCleave(batch, place, swing.size, flipped, angle, 1 - linger, swing.spread)
  if (image.complete && image.naturalWidth && t < 1.4) drawBlade(batch, x, cy, direction, flipped, angle, swing.size, image, fx * (t < 1 ? 1 : Math.max(0, 1 - (t - 1) / 0.4)))
}

/** La alabarda a `angle` del centro de su abanico; hacia la izquierda va espejada (de arriba hacia abajo) */
function drawBlade(batch: Batch, x: number, y: number, direction: number, flipped: boolean, angle: number, size: number, image: HTMLImageElement, alpha: number) {
  const { art, width, height } = bladeCell(batch, image, HALBERD_LENGTH, size)
  // Espejar de arriba a abajo es dar media vuelta y espejar de lado
  const a = flipped ? direction - angle + Math.PI : direction + angle
  batch.sprite(art, x, y, Math.cos(a), Math.sin(a), flipped ? -1 : 1, (ALABARDA.radius + 6 - HALBERD_LENGTH) * size - 1, -height / 2, width, height, alpha)
}

/**
 * La alabarda antes del golpe: aparece levantada al comienzo del abanico, apuntando al blanco; se tensa hacia atrás y
 * brilla cada vez más hasta que barre.
 */
function drawHalberdWindup(batch: Batch, x: number, y: number, swing: Swing, age: number, image: HTMLImageElement) {
  if (!image.complete || !image.naturalWidth) return
  const k = Math.min(1, age / ALABARDA.windup)
  const direction = swing.angle ?? 0
  const flipped = Math.cos(direction) < 0
  const cy = y + ALABARDA.originY
  // Se echa hacia atrás de a poco (unos grados más allá del comienzo del barrido)
  const angle = toRadians((swing.spread !== undefined ? -swing.spread : ALABARDA.from) - 12 * ease(k))
  const alpha = fx * Math.min(1, age / 0.2)
  // Brillo que crece en la hoja
  if (k > 0.2) {
    const glow = batch.cell('brillo-alabarda', 68, 68, (c) => {
      const light = c.createRadialGradient(34, 34, 0, 34, 34, 34)
      light.addColorStop(0, 'rgba(255, 200, 110, 0.55)')
      light.addColorStop(1, 'rgba(255, 150, 60, 0)')
      c.fillStyle = light
      c.fillRect(0, 0, 68, 68)
    })
    const a = flipped ? direction - angle : direction + angle
    const far = (ALABARDA.radius - 20) * swing.size
    const r = 34 * swing.size
    batch.rect(glow, x + Math.cos(a) * far - r, cy + Math.sin(a) * far - r, r * 2, r * 2, alpha * k, 1)
  }
  drawBlade(batch, x, cy, direction, flipped, angle, swing.size, image, alpha)
}

/** Colores del eco (ancho, color y opacidad de cada trazo): ámbar el de la Alabarda, dorado y más intenso el del rey */
const ECHO_COLORS = [[16, '255, 140, 50', 0.12], [7, '255, 200, 110', 0.4], [2.5, '255, 250, 225', 0.55]] as const
const REY_ECHO_COLORS = [[20, '255, 190, 60', 0.16], [9, '255, 225, 120', 0.45], [3, '255, 255, 235', 0.6]] as const

/** Lado del hacha en pantalla (la del verdugo es más grande); el área la agranda */
const AXE_SIZE = { hacha: 66, verdugo: 78 }

/** Hachas en el aire, girando */
function drawAxes(batch: Batch, axes: Axe[], sprites: Sprites) {
  for (const axe of axes) {
    const image = axe.weapon === 'verdugo' ? sprites.axeVerdugo : sprites.axe
    if (!image.complete || !image.naturalWidth) continue
    const base = axe.weapon === 'verdugo' ? VERDUGO.radius : HACHA.radius
    const size = Math.round(AXE_SIZE[axe.weapon] * (axe.radius / base))
    // El resplandor de la del verdugo ya va en su dibujo (desenfocarlo en cada cuadro es carísimo)
    const shine = axe.weapon === 'verdugo' && !low
    const side = size + 40
    const art = batch.cell(`${axe.weapon}${size}${shine}`, side, side, (c) => {
      if (shine) {
        c.shadowColor = 'rgba(255, 90, 40, 0.9)'
        c.shadowBlur = 14
      }
      c.drawImage(image, 20, 20, size, size)
    })
    batch.sprite(art, axe.x, axe.y, Math.cos(axe.angle), Math.sin(axe.angle), 1, -side / 2, -side / 2, side, side, fx)
  }
}

/** Lado de cada cuadro de la calavera en la hoja y en pantalla (el área la agranda), y a qué altura está el centro del cráneo */
const SKULL_FRAME = 144
const SKULL_SIZE = 74
const SKULL_CENTER_Y = 0.58

/** Largo de la pelota en pantalla (el área la agranda) */
const BALL_SIZE = 44

/** Guinda: gira en el aire hacia el lado al que va */
function drawBalls(batch: Batch, balls: Ball[], image: HTMLImageElement) {
  if (!balls.length || !image.complete || !image.naturalWidth) return
  for (const b of balls) {
    const length = Math.round(BALL_SIZE * (b.radius / GUINDA.radius))
    const height = (length * image.naturalHeight) / image.naturalWidth
    // Un píxel de aire alrededor: girada, el borde queda suave
    const art = batch.cell(`guinda${length}`, length + 2, height + 2, (c) => c.drawImage(image, 1, 1, length, height))
    const angle = b.age * GUINDA.spin * Math.PI * 2 * (b.vx < 0 ? -1 : 1)
    batch.sprite(art, b.x, b.y, Math.cos(angle), Math.sin(angle), 1, -length / 2 - 1, -height / 2 - 1, length + 2, height + 2, fx)
  }
}

/** Largo del plátano en pantalla (el nivel y el área lo agrandan) */
const BANANA_SIZE = 50

/** Plátanos: giran en el aire; al salir y al llegar a la mano son más chicos. Dónde están sale del reloj (ver `bananaAt`) */
function drawBananas(batch: Batch, q: Player, clock: number, image: HTMLImageElement) {
  if (!q.bananas.length || !image.complete || !image.naturalWidth) return
  for (const b of q.bananas) {
    const at = bananaAt(b, q.x, q.y + SLASH.originY, clock)
    if (at.t <= 0 || at.t >= 1) continue
    const full = Math.round(BANANA_SIZE * (b.radius / PLATANO.radius))
    const tall = (full * image.naturalHeight) / image.naturalWidth
    const art = batch.cell(`platano${full}`, full + 2, tall + 2, (c) => c.drawImage(image, 1, 1, full, tall))
    const angle = (clock - b.at) * PLATANO.spin * Math.PI * 2 * b.side
    const size = Math.min(1, 0.5 + 4 * Math.min(at.t, 1 - at.t))
    const w = (full + 2) * size
    const h = (tall + 2) * size
    batch.sprite(art, at.x, at.y, Math.cos(angle), Math.sin(angle), 1, -w / 2, -h / 2, w, h, fx)
  }
}

/** Largo de un kunai clavado (asoma del enemigo) */
const STUCK_LENGTH = 36

/** El dibujo de un kunai, de `length` de largo */
function kunaiCell(batch: Batch, image: HTMLImageElement, length: number): { art: Cell; width: number; height: number } | null {
  if (!image.complete || !image.naturalWidth) return null
  const kh = (length * image.naturalHeight) / image.naturalWidth
  // Un píxel de aire alrededor: girado, el borde queda suave
  return { art: batch.cell(`${image.src}${length}`, length + 2, kh + 2, (c) => c.drawImage(image, 1, 1, length, kh)), width: length + 2, height: kh + 2 }
}

/** Kunais que estallan: un fogonazo que se abre y las hojas saliendo para todos lados */
function drawBlasts(batch: Batch, blasts: Blast[], clock: number, image: HTMLImageElement) {
  const glow = glowCell(batch, 'remate', '255, 190, 90')
  const ring = batch.cell('remate-borde', 160, 160, (c) => {
    c.strokeStyle = 'rgba(255, 232, 170, 0.9)'
    c.lineWidth = 4
    c.beginPath()
    c.arc(80, 80, 77, 0, Math.PI * 2)
    c.stroke()
  })
  const blade = kunaiCell(batch, image, STUCK_LENGTH)
  for (const b of blasts) {
    const t = (clock - b.at) / BLAST_TIME
    if (t < 0 || t >= 1) continue
    const open = ease(t)
    const size = b.radius * 2.3 * (0.45 + 0.55 * open)
    batch.rect(glow, b.x - size / 2, b.y - size / 2, size, size, fx * (1 - t), 1)
    batch.rect(glow, b.x - size / 4, b.y - size / 4, size / 2, size / 2, fx * (1 - t), 1)
    // El borde del golpe, que se abre hasta donde llega
    const edge = b.radius * 2 * open
    batch.rect(ring, b.x - edge / 2, b.y - edge / 2, edge, edge, fx * (1 - t))
    if (blade) for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + b.x
      const d = b.radius * open
      batch.sprite(blade.art, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, Math.cos(a), Math.sin(a), 1, -blade.width / 2, -blade.height / 2, blade.width, blade.height, fx * (1 - t * t))
    }
  }
}

/** Calaveras: mastican mientras vuelan y miran hacia donde van (el fuego queda atrás); aparecen y se apagan de a poco */
function drawSkulls(batch: Batch, skulls: Skull[], plain: HTMLImageElement, coro: HTMLImageElement) {
  for (const s of skulls) {
    const sheet = s.coro ? coro : plain
    if (!sheet.complete || !sheet.naturalWidth) continue
    const shown = Math.min(1, s.age / CALAVERA.fade, (s.duration - s.age) / CALAVERA.fade)
    if (shown <= 0) continue
    const full = Math.round(SKULL_SIZE * (s.radius / CALAVERA.radius))
    const size = full * (0.6 + 0.4 * shown)
    const frame = Math.floor(s.age * CALAVERA.fps) % CALAVERA.frames
    const art = batch.cell(`calavera${s.coro ? '-coro' : ''}${full}-${frame}`, full, full, (c) => c.drawImage(sheet, frame * SKULL_FRAME, 0, SKULL_FRAME, SKULL_FRAME, 0, 0, full, full))
    batch.sprite(art, s.x, s.y, 1, 0, s.vx > 0 ? -1 : 1, -size / 2, -size * SKULL_CENTER_Y, size, size, fx * shown)
  }
}

/** Los tres trazos de un eco (ver `ECHO_COLORS`) atravesados, uno sobre otro: el dibujo con que se hace su cinta */
function echoCells(batch: Batch, name: string, colors: readonly (readonly [number, string, number])[]): { band: Cell; cap: Cell; half: number } {
  const wide = colors[0][0] + 4
  const paint = (cap: boolean) => (c: CanvasRenderingContext2D) => {
    if (!low) c.globalCompositeOperation = 'lighter'
    for (const [width, color, a] of colors) {
      c.fillStyle = `rgba(${color}, ${a})`
      if (!cap) c.fillRect(0, (wide - width) / 2, 8, width)
      else {
        c.beginPath()
        c.arc(0, wide / 2, width / 2, -Math.PI / 2, Math.PI / 2)
        c.fill()
      }
    }
  }
  const key = `${name}${low}`
  return { band: batch.cell(key, 8, wide, paint(false)), cap: batch.cell(`${key}-punta`, wide / 2, wide, paint(true)), half: wide / 2 }
}

/** Una onda de luz que sigue los puntos, con las puntas redondas */
function drawWave(batch: Batch, cells: { band: Cell; cap: Cell; half: number }, points: { x: number; y: number }[], size: number, alpha: number) {
  const n = points.length
  if (n < 2) return
  const half = cells.half * size
  const glow = low ? 0 : 1
  batch.ribbon(cells.band, points, () => half, () => alpha, glow)
  for (const [end, before] of [[points[0], points[1]], [points[n - 1], points[n - 2]]]) {
    const long = Math.hypot(end.x - before.x, end.y - before.y) || 1
    batch.sprite(cells.cap, end.x, end.y, (end.x - before.x) / long, (end.y - before.y) / long, 1, 0, -half, half, half * 2, alpha, 0, glow)
  }
}

/**
 * Eco de la Alabarda del rey: media onda dorada de 180°, ya doblada contra los bordes donde rebota (ver `reyEchoPoints`),
 * con una réplica tenue detrás; las partes que acaban de rebotar brillan más mientras tiemblan.
 */
function drawReyEcho(batch: Batch, echo: Echo, alpha: number) {
  const cells = echoCells(batch, 'eco-rey', REY_ECHO_COLORS)
  const spark = batch.cell('chispa', 24, 24, (c) => {
    c.fillStyle = 'rgb(255, 240, 180)'
    c.beginPath()
    c.arc(12, 12, 10, 0, Math.PI * 2)
    c.fill()
  })
  for (const [back, strength] of low ? [[0, 1]] : [[18 * echo.size, 0.4], [0, 1]]) {
    const points = reyEchoPoints(echo, back)
    drawWave(batch, cells, points, echo.size, alpha * strength)
    // Chispas donde la onda rebota
    for (const q of points) {
      if (q.shake <= 0) continue
      const r = 1.2 * (4 + 6 * q.shake) * echo.size
      batch.sprite(spark, q.x, q.y, 1, 0, 1, -r, -r, r * 2, r * 2, 0.6 * q.shake * alpha * strength, 0, low ? 0 : 1)
    }
  }
}

/** En cuántos tramos se dibuja la media onda de la alabarda */
const ECHO_STEPS = 32

/**
 * Eco de la alabarda: una onda de choque ámbar (un arco de anillo, abierto hacia el jugador) con una réplica más tenue
 * detrás; se enciende al salir y se apaga al final de su recorrido.
 */
function drawEcho(batch: Batch, echo: Echo) {
  const travelled = echo.range - echo.left
  const alpha = fx * Math.min(1, travelled / 30) * Math.min(1, echo.left / (echo.range * 0.4))
  if (alpha <= 0) return
  if (echo.rey) {
    drawReyEcho(batch, echo, alpha)
    return
  }
  // Media circunferencia (180°) centrada donde salió, que se agranda al avanzar
  const cells = echoCells(batch, 'eco', ECHO_COLORS)
  const bend = echoRadius(echo)
  const cx = echo.x - Math.cos(echo.angle) * bend
  const cy = echo.y - Math.sin(echo.angle) * bend
  const ring = (back: number, strength: number) => {
    const r = Math.max(1, bend - back)
    const points = Array.from({ length: ECHO_STEPS + 1 }, (_, i) => {
      const a = echo.angle + (i / ECHO_STEPS - 0.5) * Math.PI
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }
    })
    drawWave(batch, cells, points, echo.size, alpha * strength)
  }
  if (!low) ring(16 * echo.size, 0.4)
  ring(0, 1)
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
  if (!calm && after >= 0 && after < ERASE_FLASH) {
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
  const icon = weapon === 'coro' ? sprites.coroIcon : weapon === 'juramento' ? sprites.juramentoIcon : weapon === 'averno' ? sprites.avernoIcon : weapon === 'camino' ? sprites.trailIcon : weapon === 'guinda' ? sprites.ballIcon : weapon === 'platano' ? sprites.bananaIcon : weapon === 'calavera' ? sprites.skullIcon : weapon === 'hacha' ? sprites.axe : weapon === 'verdugo' ? sprites.axeVerdugo : weapon === 'rayo' ? sprites.rayoIcon : weapon === 'sigilo' ? sprites.sigilIcon : weapon === 'antorcha' ? sprites.torchIcon : weapon === 'pentagrama' ? sprites.pentagramIcon : weapon === 'luna' ? sprites.moonIcon : weapon === 'espinas' ? sprites.thornsIcon : isOrbital(weapon) ? sprites.orbs[weapon] : null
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

/**
 * Destello de los golpes: blanco y muy corto. A un enemigo que recibe golpes sin parar no lo deja pintado: vuelve a destellar
 * recién pasado un rato. Por enemigo, cuándo fue el último (en segundos de partida).
 */
const flashes = new Map<number, number>()
const FLASH_TIME = 0.09
const FLASH_REST = 0.35
function flashOf(id: number, hurtAt: number, clock: number): number {
  let at = flashes.get(id) ?? -Infinity
  if (hurtAt > at + FLASH_REST || at > clock) {
    if (clock - hurtAt >= FLASH_TIME) return 0
    if (flashes.size > 6000) flashes.clear()
    flashes.set(id, (at = hurtAt))
  }
  const k = (clock - at) / FLASH_TIME
  return k < 0 || k >= 1 ? 0 : (1 - k * k) * (calm ? 0.35 : 1)
}

/** Los cuadros del enemigo; se arman la primera vez que hacen falta (cuando la imagen ya cargó) */
function enemyFrames(sprites: Sprites, kind: EnemyKind): Cell[] | null {
  const cached = sprites.batch.memo.get(kind) as Cell[] | undefined
  if (cached) return cached
  const image = { ghost: sprites.ghost, cuervo: sprites.raven, zombie: sprites.zombie, esqueleto: sprites.skeleton, cerco: sprites.skeleton, sepulturero: sprites.boss, rey: sprites.king, arbol: sprites.tree, cazador: sprites.hunter, ahogado: sprites.drowned, llorona: sprites.weeper }[kind]
  wake(image)
  if (!image.complete || !image.naturalWidth) return null
  const frames = buildEnemyFrames(sprites.batch, image, kind)
  sprites.batch.memo.set(kind, frames)
  return frames
}

/** Un dibujo suelto en la hoja de la tanda; null si la imagen todavía no cargó */
function imageCell(batch: Batch, image: HTMLImageElement, width: number, height: number): Cell | null {
  if (!image.complete || !image.naturalWidth) return null
  return batch.cell(image.src, width, height, (ctx) => ctx.drawImage(image, 0, 0, width, height))
}

/** La sombra del piso, en la hoja (mide SHADOW.width × SHADOW.height, centrada) */
const SHADOW = { width: 50, height: 20 }
const shadowCell = (batch: Batch): Cell => batch.cell('sombra', SHADOW.width, SHADOW.height, (ctx) => drawShadow(ctx, SHADOW.width / 2, SHADOW.height / 2))

/** `numbers`: los números de daño (se apagan en Configuración → Jugabilidad); el destello de los críticos se ve siempre */
/** Calidad visual baja: sin brillos sumados ni desenfoques, menos partículas, números y estela (ver `draw`) */
let low = false
/** Adornos del mapa (luces que tiemblan, polvo, clima, destellos): solo en calidad Alta */
let decor = true
/** Sin destellos ni temblores, y colores para daltonismo (Configuración) */
let calm = false
let safeColors = false
let outline = true
let numberScale = 1
/** Opacidad que eligió el jugador para sus ataques */
let ownAttacks = 1

/** Cómo se dibuja, además de la partida (sale de Configuración) */
export interface DrawOptions {
  numbers: boolean
  /** Tamaño de los números de daño (1: normal) */
  numberScale: number
  quality: 'alta' | 'media' | 'baja'
  /** Opacidad de los ataques propios (0 a 1) */
  attacks: number
  calm: boolean
  colorblind: boolean
  /** Borde claro alrededor del personaje propio */
  outline: boolean
  /** Temblor de la cámara, en píxeles del mapa */
  shakeX: number
  shakeY: number
}

/** Opacidad de las armas que se están dibujando (ver `effectAlpha`) */
let fx = 1

/** Cuanta más área, más transparentes las armas (desde el 150 % y hasta un 35 %); las de los compañeros, todavía más */
function effectAlpha(p: Player, ally: boolean): number {
  const area = bonusOf(p).size * (1 + growthAt(p.character, p.level).area)
  const alpha = Math.max(0.35, Math.min(1, Math.sqrt(1.5 / area)))
  return ally ? alpha * (0.5 + 0.5 * alpha) : alpha * ownAttacks
}

/** Dónde estaba la cámara en el cuadro anterior */
const lastCam = { x: NaN, y: NaN }

export function draw(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites, options: DrawOptions): void {
  low = options.quality === 'baja'
  decor = options.quality === 'alta'
  calm = options.calm
  safeColors = options.colorblind
  outline = options.outline
  numberScale = options.numberScale
  ownAttacks = options.attacks
  const { dpr } = sprites
  // Con la ventana sin tamaño no hay nada que dibujar
  if (!dpr) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  // Todo lo que sigue se dibuja en coordenadas del mapa. Mientras se mueve, la cámara va en fracciones de píxel: de a píxeles
  // enteros avanzaba 1, 2, 1, 1, 2… por cuadro y el suelo vibraba (más en los mapas con mucho detalle, como Teodelina).
  // Quieta, se redondea para que el suelo se vea bien nítido.
  const view = game.player.view
  // (el temblor de los golpes no puede mostrar lo que hay fuera del mapa)
  const wantX = Math.max(0, Math.min(game.worldWidth - view.width, view.x + options.shakeX))
  const wantY = Math.max(0, Math.min(game.worldHeight - view.height, view.y + options.shakeY))
  const still = wantX === lastCam.x && wantY === lastCam.y
  lastCam.x = wantX
  lastCam.y = wantY
  const camX = still ? Math.round(wantX * dpr) / dpr : wantX
  const camY = still ? Math.round(wantY * dpr) / dpr : wantY
  ctx.translate(-camX, -camY)
  sprites.ground.world = game
  drawGround(ctx, sprites.ground, camX, camY, view.width, view.height, !still)
  const players = game.players

  // Camino infernal y fuego de las antorchas, en el suelo
  if (players.some((q) => q.fires.length || q.trail.length)) wake(sprites.fire)
  for (const q of players) if (q.trail[0]?.averno) wake(sprites.fireAverno)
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

  watchPlayers(game)
  if (!low && !calm) drawWaves(ctx, game)

  // De acá hasta los kunais va todo en una tanda: es lo que aparece de a cientos
  const { batch } = sprites
  batch.begin(camX, camY, dpr)

  if (decor) {
    if (game.map === 'teodelina') drawFog(batch, game.clock, camX, camY, view.width, view.height)
    if (game.map === 'bosque') drawFog(batch, game.clock, camX, camY, view.width, view.height, '120, 190, 165')
    if (game.map === 'pantano') drawFog(batch, game.clock, camX, camY, view.width, view.height, '130, 190, 170')
    drawLights(batch, sprites.ground.look.glow, sprites.ground.lights, game.clock, camX, camY, view.width, view.height)
    drawDust(batch, game)
  }
  // Luz tenue a los pies del jugador de esta pantalla: se lo encuentra rápido entre la horda
  if (!low && !game.player.down) {
    const me = game.player
    batch.rect(glowCell(batch, 'luz-propia', '255, 232, 180'), me.x - 95, me.y + PLAYER_FEET - 50, 190, 96, 0.6, 1)
  }

  if (!low && sprites.ground.ponds) drawShimmer(batch, pondsIn(game, camX, camY, view.width, view.height), game.clock)
  // Lento por el grito de La Llorona: un charco de luz fría a los pies
  for (const q of players) if (q.slowUntil > game.clock && !q.down) batch.rect(glowCell(batch, 'lento', '110, 190, 255'), q.x - 52, q.y + PLAYER_FEET - 24, 104, 48, Math.min(1, (q.slowUntil - game.clock) * 2), 1)

  // Gemas de experiencia, por debajo de los enemigos
  const gems = game.gems
  const gw = sprites.gem.width / dpr
  const rw = gw * RED_GEM_SCALE
  const gemLeft = camX - gw
  const gemRight = camX + view.width + gw
  const gemTop = camY - gw
  const gemBottom = camY + view.height + gw
  const gemCell = batch.cell('gema', gw, gw, (c) => c.drawImage(sprites.gem, 0, 0, gw, gw))
  const redCell = safeColors
    ? batch.cell('gema-blanca', rw, rw, (c) => c.drawImage(makeGem(dpr, '#4a4a4a', '#ffffff'), 0, 0, rw, rw))
    : batch.cell('gema-roja', rw, rw, (c) => c.drawImage(sprites.redGem, 0, 0, rw, rw))
  const covers = coversIn(game, sprites, camX, camY, view.width, view.height)
  const hidden: typeof gems = []
  for (let i = 0; i < gems.length; i++) {
    const gem = gems[i]
    if (gem.x < gemLeft || gem.x > gemRight || gem.y < gemTop || gem.y > gemBottom) continue
    if (covers.length && covers.some((o) => behind(o, gem.x, gem.y, 0))) hidden.push(gem)
    // Destello: cada una brilla un instante cada tanto, según dónde está
    if (decor && !calm) {
      const shine = fract(game.clock * 0.3 + gem.x * 0.137 + gem.y * 0.071) / 0.1
      if (shine < 1) {
        const s = 15 * Math.sin(shine * Math.PI)
        sparks.push(gem.x + gw * 0.16, gem.y - gw * 0.2, s)
      }
    }
    if (gem.red) batch.rect(redCell, gem.x - rw / 2, gem.y - rw / 2, rw, rw)
    else batch.rect(gemCell, gem.x - gw / 2, gem.y - gw / 2, gw, gw)
  }

  if (sparks.length) {
    const spark = batch.cell('destello', 24, 24, paintSpark)
    for (let i = 0; i < sparks.length; i += 3) batch.rect(spark, sparks[i] - sparks[i + 2] / 2, sparks[i + 1] - sparks[i + 2] / 2, sparks[i + 2], sparks[i + 2], 1, 1)
    sparks.length = 0
  }

  // Maestría: quieta en el suelo, con su contorno
  for (const relic of game.relics) {
    if (relic.x < gemLeft - 20 || relic.x > gemRight + 20 || relic.y < gemTop - 20 || relic.y > gemBottom + 20) continue
    const art = outlinedIcon(batch, iconImage(PASSIVES[relic.id].icon), RELIC_SIZE, '#ffdf7e')
    if (!art) continue
    const side = RELIC_SIZE + ICON_OUTLINE * 2
    batch.rect(shadowCell(batch), relic.x - SHADOW.width / 2, relic.y + RELIC_SIZE * 0.45 - SHADOW.height / 2, SHADOW.width, SHADOW.height)
    batch.rect(art, relic.x - side / 2, relic.y - side / 2, side, side)
  }

  // Manzanas, imanes y monedas: flotando apenas (las monedas, más chicas; el imán, con contorno)
  const outlined = APPLE_SIZE + ICON_OUTLINE * 2
  const pickups = [
    [sprites.apple, game.apples, APPLE_SIZE],
    [sprites.magnet, game.magnets, outlined],
    [sprites.coin, game.coins, COIN_SIZE],
  ] as const
  for (const [image, list, size] of pickups) {
    const art = !list.length ? null : image === sprites.magnet ? outlinedIcon(batch, image, APPLE_SIZE, '#fff6dc') : imageCell(batch, image, size, size)
    if (!art) continue
    const shadow = shadowCell(batch)
    for (const a of list) {
      if (a.x < gemLeft - 20 || a.x > gemRight + 20 || a.y < gemTop - 20 || a.y > gemBottom + 20) continue
      batch.rect(shadow, a.x - SHADOW.width / 2, a.y + size * 0.4 - SHADOW.height / 2, SHADOW.width, SHADOW.height)
      const bob = Math.sin(game.clock * 3 + a.x) * 2
      batch.rect(art, a.x - size / 2, a.y - size / 2 - size * 0.2 + bob, size, size)
    }
  }

  drawRoots(batch, game, sprites)
  drawWails(batch, game)

  // Enemigos: cuerpos y después sus barras de vida
  const enemies = game.enemies
  // Solo se dibujan los que asoman en pantalla (los de afuera no se ven y cuestan lo mismo)
  const left = camX - 110
  const right = camX + view.width + 110
  const top = camY - 60
  const bottom = camY + view.height + 180
  // Cuadros de caminata del zombi: su velocidad crece parejo con los minutos, así que lo caminado (en "segundos a velocidad
  // inicial") es t + a·t²/2; la animación avanza a ese ritmo y nunca salta
  const accel = ENEMY_SPEED_PER_MINUTE / 60 / ENEMY_SPEED
  const walkTime = (game.clock + (accel * game.clock * game.clock) / 2) * ENEMY_FPS.zombie
  const g = SHEET_GUTTER
  for (const e of enemies) if (e.elite && e.x > left && e.x < right && e.y > top && e.y < bottom) drawAura(batch, e, game.clock)
  const drawBody = (e: Enemy): void => {
    const big = e.elite ? ELITE.size : 1
    const cells = enemyFrames(sprites, e.kind)
    if (!cells) return
    const look = ENEMY_LOOKS[e.kind]
    const cw = look.width + g * 2
    const ch = look.height + g * 2
    const hurt = flashOf(e.id, e.hurtAt, game.clock)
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
      const shift = (ZOMBIE_SHIFT[frame] * look.width) / look.frameWidth
      batch.sprite(cells[frame], e.x, e.y + look.feet + bob, Math.cos(lean), Math.sin(lean), mirror, (-look.width / 2 - g - shift) * big, (-look.height - g) * big, cw * big, ch * big, 1, hurt)
      return
    }
    // El cerco está parado: siempre el primer cuadro
    let frame = e.kind === 'cerco' ? 0 : Math.floor(game.clock * ENEMY_FPS[e.kind] + e.phase * framesOf(e.kind)) % walkFrames(e.kind)
    if (e.kind === 'ahogado') {
      drawDrowned(batch, game, sprites, e, cells, (walkTime / ENEMY_FPS.zombie) * ENEMY_FPS.ahogado + e.phase * DROWNED_WALK, mirror, hurt)
      return
    }
    if (e.kind === 'llorona') {
      drawWeeper(batch, game, e, cells, frame, mirror, hurt * 0.4)
      return
    }
    if (e.aimAt !== undefined) {
      const aim = (game.clock - e.aimAt) / HUNTER.aim
      frame = HUNTER_WALK + (aim < 0.25 ? 0 : aim < 0.6 ? 1 : aim < 1 ? 2 : 3)
    }
    // Al jefe le pegan sin parar: el destello va suave
    batch.sprite(cells[frame], e.x, e.y + look.feet, 1, 0, mirror, (-look.width / 2 - g) * big, (-look.height - g) * big, cw * big, ch * big, 1, isBoss(e.kind) ? hurt * 0.4 : hurt)
  }
  // Los que pasan por detrás de una arboleda o de una piedra grande van antes que ella, así los tapa; los que vuelan, nunca
  const waiting: Enemy[][] = covers.map(() => [])
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    if (e.x < left || e.x > right || e.y < top || e.y > bottom) continue
    const at = covers.length && !overWater(e.kind) ? covers.findIndex((o) => behind(o, e.x, e.y + FEET, ENEMY_LOOKS[e.kind].width * 0.4)) : -1
    if (at >= 0) waiting[at].push(e)
    else if (!covers.length) drawBody(e)
  }
  if (covers.length) {
    covers.forEach((o, i) => {
      if (!waiting[i].length) return
      for (const e of waiting[i]) drawBody(e)
      batch.sprite(coverCell(batch, o), o.x, o.y, 1, 0, 1, 0, 0, o.w, o.h)
    })
    const gone = new Set(waiting.flat())
    for (const e of enemies) if (!gone.has(e) && e.x > left && e.x < right && e.y > top && e.y < bottom) drawBody(e)
    // Las gemas que quedaron atrás se ven igual
    for (const gem of hidden) {
      const size = gem.red ? rw : gw
      batch.rect(gem.red ? redCell : gemCell, gem.x - size / 2, gem.y - size / 2, size, size)
    }
  }
  // Kunais clavados: entran por donde venían y asoman del cuerpo
  for (const e of enemies) {
    if (!e.stuck?.length || e.x < left || e.x > right || e.y < top || e.y > bottom) continue
    const depth = radiusOf(e.kind) * 0.8 + 12
    // Brilla más cuantos más tiene: con uno más, estallan
    const halo = glowCell(batch, 'marca', '255, 205, 110')
    const light = e.stuck.length > 1 ? 0.95 : 0.5
    e.stuck.forEach((s, i) => {
      const k = kunaiCell(batch, s.weapon === 'gemelos' ? sprites.kunaiGemelos : wake(sprites.kunai), STUCK_LENGTH)
      if (!k) return
      const c = Math.cos(s.angle)
      const n = Math.sin(s.angle)
      const aside = ((i % 3) - 0.5) * 9
      batch.rect(halo, e.x - c * depth - n * aside - 20, e.y - 26 - n * depth + c * aside, 40, 40, light, 1)
      batch.sprite(k.art, e.x - c * depth - n * aside, e.y - 6 - n * depth + c * aside, c, n, 1, -k.width / 2, -k.height / 2, k.width, k.height)
    })
  }
  // Recién muertos: un destello blanco y se apagan
  for (const d of game.dying) {
    if (d.x < left || d.x > right || d.y < top || d.y > bottom) continue
    if (game.clock - d.at >= DEATH_TIME) continue
    const cells = enemyFrames(sprites, d.kind)
    if (!cells) continue
    const look = ENEMY_LOOKS[d.kind]
    const frame = d.kind === 'cerco' ? 0 : Math.floor(d.at * ENEMY_FPS[d.kind] + d.phase * framesOf(d.kind)) % walkFrames(d.kind)
    const mirror = chasedX(players, d.x, d.y) < d.x ? -1 : 1
    batch.sprite(cells[frame], d.x, d.y + look.feet, 1, 0, mirror, -look.width / 2 - g, -look.height - g, look.width + g * 2, look.height + g * 2, Math.max(0, 1 - (game.clock - d.at) / DEATH_TIME), Math.max(0, 1 - (game.clock - d.at) / FLASH_TIME) * (calm ? 0.35 : 1))
  }
  drawBursts(batch, game, left, right, top, bottom)
  drawOpenings(batch, game)
  if (!low) drawRises(batch, game)
  // Barras de vida (los cuervos, de un solo golpe, no llevan)
  const barEdge = batch.solid('#1c1412')
  const barBack = batch.solid('#c9c1b4')
  const barFill = batch.solid(safeColors ? '#d96c00' : '#d8323a')
  const bars: typeof enemies = []
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    // (solo los que ya recibieron algún golpe: los sanos no la necesitan)
    if (!isBoss(e.kind) && !e.elite && e.hp < e.maxHp && e.maxHp > 1 && e.x > left && e.x < right && e.y > top && e.y < bottom) bars.push(e)
  }
  for (const e of bars) batch.rect(barEdge, e.x - 18, e.y + ENEMY_BAR_Y, 36, 6)
  for (const e of bars) batch.rect(barBack, e.x - 17, e.y + ENEMY_BAR_Y + 1, 34, 4)
  for (const e of bars) batch.rect(barFill, e.x - 17, e.y + ENEMY_BAR_Y + 1, (34 * Math.max(0, e.hp)) / e.maxHp, 4)
  // La de los élites: dorada, más ancha y siempre a la vista
  const gold = batch.solid(`rgb(${ELITE_COLOR})`)
  for (const e of enemies) {
    if (!e.elite || e.x < left || e.x > right || e.y < top || e.y > bottom) continue
    const y = e.y + ENEMY_BAR_Y * ELITE.size - 4
    batch.rect(barEdge, e.x - 27, y - 1, 54, 8)
    batch.rect(batch.solid('#4a3d38'), e.x - 26, y, 52, 6)
    batch.rect(gold, e.x - 26, y, (52 * Math.max(0, e.hp)) / e.maxHp, 6)
  }
  // La vida del jefe está en la barra de arriba; sobre él va solo si hay más de uno (en grupo)
  const crowns = enemies.reduce((n, e) => n + (isBoss(e.kind) ? 1 : 0), 0)
  if (crowns > 1) for (const e of enemies) {
    if (!isBoss(e.kind)) continue
    const { y, width, height } = e.kind === 'rey' ? KING_BAR : e.kind === 'arbol' ? TREE_BAR : e.kind === 'llorona' ? WEEPER_BAR : BOSS_BAR
    batch.rect(barEdge, e.x - width / 2 - 2, e.y + y - 2, width + 4, height + 4)
    batch.rect(batch.solid('#4a3d38'), e.x - width / 2, e.y + y, width, height)
    batch.rect(barFill, e.x - width / 2, e.y + y, (width * Math.max(0, e.hp)) / e.maxHp, height)
  }

  // Flechas de los cazadores
  if (game.shots.length) {
    const art = imageCell(batch, wake(sprites.curse), SHOT_ART.width, SHOT_ART.height)
    const halo = glowCell(batch, 'flecha-maldita', '90, 255, 190')
    for (const s of game.shots) {
      const { x, y } = shotAt(s, game.clock)
      if (game.clock < s.at || x < left || x > right || y < top || y > bottom) continue
      const angle = Math.atan2(s.vy, s.vx)
      const c = Math.cos(angle)
      const n = Math.sin(angle)
      batch.rect(halo, x + c * 18 - 22, y + n * 18 - 22, 44, 44, 0.8, 1)
      if (art) batch.sprite(art, x, y, c, n, 1, -SHOT_ART.width / 2, -SHOT_ART.height / 2, SHOT_ART.width, SHOT_ART.height)
    }
  }

  // Flechas en vuelo, giradas hacia donde van (las del Arco compuesto, con su propio dibujo)
  for (const q of players) for (const d of q.projectiles) {
    const compound = d.compuesto && sprites.arrowCompuesto.complete && sprites.arrowCompuesto.naturalWidth > 0
    const image = compound ? sprites.arrowCompuesto : sprites.arrow
    if (!image.complete || !image.naturalWidth) continue
    const dh = (ARROW_LENGTH * image.naturalHeight) / image.naturalWidth
    const w = ARROW_LENGTH + ARROW_OUTLINE * 2
    const h = dh + ARROW_OUTLINE * 2
    const art = batch.cell(image.src, w, h, (c) => c.drawImage(outlinedArrow(image, dh, batch.scale), 0, 0, w, h))
    batch.sprite(art, d.x, d.y, Math.cos(d.angle), Math.sin(d.angle), 1, -w / 2, -h / 2, w, h, q === game.player ? ownAttacks : 1)
  }

  // Kunais en vuelo, girados hacia donde van
  for (const q of players) for (const k of q.kunais) {
    const twin = k.weapon === 'gemelos'
    const blade = kunaiCell(batch, twin ? sprites.kunaiGemelos : wake(sprites.kunai), twin ? GEMELOS.length : KUNAI_LENGTH)
    if (!blade) continue
    batch.sprite(blade.art, k.x, k.y, Math.cos(k.angle), Math.sin(k.angle), 1, -blade.width / 2, -blade.height / 2, blade.width, blade.height, q === game.player ? ownAttacks : 1)
  }
  if (decor && !calm) {
    if (game.map === 'pradera') drawLeaves(batch, game.clock, camX, camY, view.width, view.height)
    if (game.map === 'pantano') drawWisps(batch, wake(sprites.wisp), game.clock, camX, camY, view.width, view.height)
    if (game.map === 'bosque') drawFireflies(batch, game.clock, camX, camY, view.width, view.height)
    if (game.map === 'castillo') drawMotes(batch, sprites.ground.lights, game.clock, camX, camY, view.width, view.height)
  }
  batch.flush(ctx)

  for (const q of players) {
    fx = effectAlpha(q, q !== game.player)
    batch.begin(camX, camY, dpr)
    for (const weapon of q.weapons) {
      if (weapon.id === 'tajo') for (const swing of weapon.swings) drawSlash(batch, q.x, q.y, swing.facing, game.clock - swing.at, sprites.sword, swing.size ?? 1)
      if (weapon.id === 'vampirica') for (const swing of weapon.swings) drawSlash(batch, q.x, q.y, swing.facing, game.clock - swing.at, sprites.swordVampirica, swing.size ?? 1, true, !!swing.full)
      if (weapon.id === 'alabarda') for (const swing of weapon.swings) drawHalberd(batch, q.x, q.y, swing, game.clock - swing.at, sprites.halberd)
      if (weapon.id === 'rey') for (const swing of weapon.swings) drawHalberd(batch, q.x, q.y, swing, game.clock - swing.at, sprites.halberdRey)
    }
    drawOrbits(batch, game, q, sprites)
    for (const echo of q.echoes) drawEcho(batch, echo)
    drawAxes(batch, q.axes, sprites)
    drawBalls(batch, q.balls, sprites.ball)
    drawBananas(batch, q, game.clock, sprites.banana)
    if (q.blasts.length) drawBlasts(batch, q.blasts, game.clock, wake(sprites.kunai))
    drawSkulls(batch, q.skulls, sprites.skull, sprites.skullCoro)
    for (const strike of q.strikes) {
      const sheet = strike.storm ? sprites.tormenta : sprites.rayo
      if (!sheet.complete || !sheet.naturalWidth) continue
      if (strike.storm) drawStorm(batch, strike, game.clock, sheet)
      else drawStrike(batch, strike, game.clock, sheet)
    }
    batch.flush(ctx)
    // El Pentagrama y la Profecía no dependen del área: se ven igual siempre
    ctx.globalAlpha = 1
    for (const weapon of q.weapons) {
      if (weapon.id === 'pentagrama') drawEraser(ctx, game, q, false, game.clock - weapon.firedAt, sprites.pentagram)
      if (weapon.id === 'luna') drawEraser(ctx, game, q, true, game.clock - weapon.firedAt, sprites.moon)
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
  for (const q of players) veil(ctx, covers, q)
  for (const q of players) for (const f of q.finds) drawFind(ctx, f, q.x, q.y, game.clock - f.at, sprites)
  drawHits(ctx, batch, game, camX, camY, view.width, view.height, options.numbers, dpr)
  for (const s of game.says) {
    const q = players.find((p) => p.id === s.by)
    if (q) drawBubble(ctx, SAYINGS[s.kind], q.x, q.y + PLAYER_FEET - PLAYER_HEIGHT - 50, Math.min(1, (SAY_TIME - (game.clock - s.at)) / 0.4))
  }
  // Marcas de los jugadores en el campo, un poco más arriba del lugar marcado
  for (const m of game.marks) drawMarkSign(ctx, m.x, m.y - 14, game.clock - m.at, 1.3)
}

/** Lo que tapa a quien le pasa por detrás: una pieza de arboleda o una piedra grande, con su dibujo ya escalado */
interface Cover {
  art: HTMLCanvasElement
  key: string
  x: number
  y: number
  w: number
  h: number
  /** Pisando más arriba que esto se está detrás */
  base: number
}
const NO_COVERS: Cover[] = []
/** Los que asoman en la pantalla, de atrás hacia adelante */
function coversIn(game: Game, sprites: Sprites, x: number, y: number, width: number, height: number): Cover[] {
  const { ground } = sprites
  const { dpr } = ground
  const list: Cover[] = []
  const snap = (v: number) => Math.round(v * dpr) / dpr
  const add = (key: string, art: HTMLCanvasElement, left: number, top: number, front: Footing['front'], scale: number) => {
    const at = { x: snap(left), y: snap(top), w: art.width / dpr, h: art.height / dpr }
    if (at.x < x + width && at.x + at.w > x && at.y < y + height && at.y + at.h > y) list.push({ art, key, ...at, base: top + Math.min(front[0][1], front[front.length - 1][1]) * scale })
  }
  const layout = LAYOUTS[game.map]
  if (layout?.pieces.some((p) => p.foot) && ground.scaledWalls) {
    for (const g of groupsIn(game, x, y, width, height)) {
      for (const a of g.art) {
        const { foot } = layout.pieces[a.piece]
        if (foot) add(`copa-${a.piece}-${g.mirror}`, ground.scaledWalls[a.piece][g.mirror ? 'mirrored' : 'normal'], a.x, a.y, foot.front, layout.scale)
      }
    }
  }
  const { look } = ground
  if (ground.scaledDecorations && look.decorations.some((d) => d.solid)) {
    for (const r of rocksIn(game, x, y, width, height)) {
      const { normal, mirrored } = ground.scaledDecorations[r.index]
      const d = look.decorations[r.index]
      add(`piedra-${r.index}-${r.mirror}`, (r.mirror && mirrored) || normal, r.left, r.top, d.solid!.front, look.scale * (d.size ?? 1))
    }
  }
  return list.length ? list.sort((a, b) => a.base - b.base) : NO_COVERS
}
const behind = (o: Cover, x: number, footY: number, half: number): boolean => footY < o.base && footY > o.y && x + half > o.x && x - half < o.x + o.w
const coverCell = (batch: Batch, o: Cover): Cell => batch.cell(o.key, o.w, o.h, (c) => c.drawImage(o.art, 0, 0, o.w, o.h))
/** Un jugador detrás de una copa: se lo ve a través de las hojas, para no perderlo */
const VEIL = 0.6
function veil(ctx: CanvasRenderingContext2D, covers: Cover[], p: Player): void {
  for (const o of covers) {
    if (!behind(o, p.x, p.y + FEET, PLAYER_WIDTH * 0.4)) continue
    ctx.save()
    ctx.beginPath()
    ctx.rect(p.x - PLAYER_WIDTH, p.y + PLAYER_FEET - PLAYER_HEIGHT, PLAYER_WIDTH * 2, PLAYER_HEIGHT + 6)
    ctx.clip()
    ctx.globalAlpha = VEIL
    ctx.drawImage(o.art, o.x, o.y, o.w, o.h)
    ctx.restore()
  }
}

/** Letra de los nombres de los jugadores (la misma que `--name` en styles.css) */
const nameFont = (size: number): string => `800 ${size}px 'Alegreya Sans SC', 'Trebuchet MS', sans-serif`
const NAME_EDGE = 'rgba(18, 12, 10, 0.95)'

/** Globo de texto con la punta hacia abajo (`top`: su borde de arriba) */
function drawBubble(ctx: CanvasRenderingContext2D, text: string, x: number, top: number, alpha: number): void {
  ctx.save()
  ctx.globalAlpha = Math.max(0, alpha)
  ctx.font = `16px 'Crimson Pro', Georgia, serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(text).width + 22
  ctx.beginPath()
  ctx.roundRect(x - w / 2, top, w, 26, 7)
  ctx.moveTo(x - 6, top + 26)
  ctx.lineTo(x, top + 34)
  ctx.lineTo(x + 6, top + 26)
  ctx.fillStyle = 'rgba(246, 234, 208, 0.96)'
  ctx.fill()
  ctx.fillStyle = '#241c18'
  ctx.fillText(text, x, top + 14)
  ctx.restore()
}

/** La Criatura: camina por los bordes, saluda con un globo y, de cerca, muestra con qué tecla hablarle. Al irse se desvanece. */
function drawMerchant(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites, camX: number, camY: number): void {
  const m = game.merchant
  const sheet = sprites.merchant
  const view = game.player.view
  if (m) wake(sheet)
  if (!m || !sheet.complete || !sheet.naturalWidth) return
  if (m.x < camX - 200 || m.x > camX + view.width + 200 || m.y < camY - 120 || m.y > camY + view.height + 120) return
  const x = m.x
  const y = m.y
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
    drawBubble(ctx, 'Otro padre ausente.', x, y + PLAYER_FEET - PLAYER_HEIGHT - 66, Math.min(1, m.greet / 0.4))
  }
  const p = game.player
  if (m.gone < 0 && !m.shopper && !p.down && Math.hypot(p.x - m.x, p.y - m.y) <= TALK_RADIUS) {
    ctx.globalAlpha = 1
    ctx.font = `${touchInUse() ? 22 : 13}px Cinzel, 'Times New Roman', serif`
    ctx.lineWidth = 4
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.fillStyle = '#ffd36a'
    const text = touchInUse() ? 'Tocala para hablar' : `${actionLabel('talk')} · Hablar`
    ctx.strokeText(text, x, y + PLAYER_FEET + 16)
    ctx.fillText(text, x, y + PLAYER_FEET + 16)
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
  cazador: ['96, 74, 46', '70, 92, 52', '110, 240, 170'],
  arbol: ['110, 88, 62', '64, 48, 34', '110, 240, 170'],
  ahogado: ['64, 104, 92', '38, 62, 58', '150, 200, 180'],
  llorona: ['220, 235, 240', '150, 190, 205', '110, 240, 200'],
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

function drawBursts(batch: Batch, game: Game, left: number, right: number, top: number, bottom: number) {
  for (const d of game.dying) {
    if (d.x < left || d.x > right || d.y < top || d.y > bottom) continue
    const age = game.clock - d.at
    if (age < 0 || age >= BURST_TIME) continue
    const k = age / BURST_TIME
    const colors = burstFill(d.kind)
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
      batch.rect(batch.solid(colors[i % colors.length]), x - size / 2, y - size / 2, size, size, 1 - k)
    }
  }
}

const fract = (v: number) => v - Math.floor(v)

/** Élite: un resplandor dorado que late alrededor del cuerpo y chispas que suben */
function drawAura(batch: Batch, e: Enemy, clock: number): void {
  // (el Ahogado que todavía está saliendo del agua no la tiene)
  if (e.kind === 'ahogado' && e.aimAt !== undefined) return
  const cell = glowCell(batch, 'aura-elite', ELITE_COLOR)
  const beat = calm ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 4.5 + e.phase * 6)
  const size = 150 + beat * 16
  batch.rect(cell, e.x - size / 2, e.y - 18 - size * 0.55, size, size * 1.1, 0.85, 1)
  batch.rect(cell, e.x - 52, e.y + 10, 104, 44, 0.9, 1)
  if (low || calm) return
  const spark = batch.solid(`rgb(${ELITE_COLOR})`)
  for (let i = 0; i < ELITE_SPARKS; i++) {
    const k = fract(clock * 0.8 + i / ELITE_SPARKS + e.phase)
    const x = e.x + Math.sin(i * 2.4 + e.phase * 9) * 34 + Math.sin(clock * 3 + i) * 4
    const s = 4.5 * (1 - k)
    batch.rect(spark, x - s / 2, e.y + 28 - k * 105 - s / 2, s, s, 1 - k)
  }
}

/** Destellos de gemas de este cuadro: x, y y tamaño de cada uno */
const sparks: number[] = []
/** Estrella de cuatro puntas */
function paintSpark(c: CanvasRenderingContext2D): void {
  c.fillStyle = '#fff'
  c.beginPath()
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 2 : 11
    c.lineTo(12 + Math.cos((i * Math.PI) / 4) * r, 12 + Math.sin((i * Math.PI) / 4) * r)
  }
  c.fill()
}

/** Mancha de luz redonda, que se apaga hacia los bordes */
const glowCell = (batch: Batch, key: string, color: string) =>
  batch.cell(key, 96, 96, (c) => {
    const g = c.createRadialGradient(48, 48, 0, 48, 48, 48)
    g.addColorStop(0, `rgba(${color}, 0.55)`)
    g.addColorStop(0.4, `rgba(${color}, 0.22)`)
    g.addColorStop(1, `rgba(${color}, 0)`)
    c.fillStyle = g
    c.fillRect(0, 0, 96, 96)
  })

/** Candelabros y braseros del castillo, faroles del bosque: su luz tiembla sobre el piso. No en calidad baja. */
function drawLights(batch: Batch, color = '255, 150, 60', lights: { x: number; y: number; size: number; seed: number }[], clock: number, camX: number, camY: number, width: number, height: number): void {
  if (!lights.length) return
  const cell = glowCell(batch, 'luz', color)
  for (const l of lights) {
    const r = l.size / 2
    if (l.x < camX - r || l.x > camX + width + r || l.y < camY - r || l.y > camY + height + r) continue
    const flicker = calm ? 0 : Math.sin(clock * 9 + l.seed) * 0.5 + Math.sin(clock * 23 + l.seed * 3) * 0.3 + Math.sin(clock * 3.1 + l.seed) * 0.2
    const size = l.size * (1 + flicker * 0.05)
    batch.rect(cell, l.x - size / 2, l.y - size / 2, size, size, 0.72 + flicker * 0.16, 1)
  }
}

/** Vuelta de `v` al rango de 0 a `size` (también con negativos) */
const wrap = (v: number, size: number) => ((v % size) + size) % size

// Clima de cada mapa. No guarda nada: cada partícula sale de su número, del reloj y de dónde está la cámara (así quedan
// quietas en el mapa mientras uno camina, y las que salen por un lado entran por el otro)
const LEAVES = 22
const LEAF_COLORS = ['#8f7a34', '#7c5a2a', '#66753a']
/** Hojas que pasan con el viento (Llanuras) */
function drawLeaves(batch: Batch, clock: number, camX: number, camY: number, width: number, height: number): void {
  const w = width + 80
  const h = height + 80
  for (let i = 0; i < LEAVES; i++) {
    const seed = fract(Math.sin(i * 12.9898) * 43758.5453)
    const color = LEAF_COLORS[i % LEAF_COLORS.length]
    const cell = batch.cell(`hoja-${color}`, 14, 8, (c) => {
      c.fillStyle = color
      c.beginPath()
      c.moveTo(0, 4)
      c.quadraticCurveTo(7, -2, 14, 4)
      c.quadraticCurveTo(7, 10, 0, 4)
      c.fill()
    })
    const x = camX - 40 + wrap(seed * w * 7 + clock * (46 + seed * 40) - camX, w)
    const y = camY - 40 + wrap(i * 97.3 + clock * (14 + seed * 12) + Math.sin(clock * 1.4 + i) * 18 - camY, h)
    const turn = clock * (1 + seed * 2) + i
    const size = 0.7 + seed * 0.5
    batch.sprite(cell, x, y, Math.cos(turn), Math.sin(turn), 1, -7 * size, -4 * size * Math.abs(Math.cos(turn * 0.7)), 14 * size, 8 * size * Math.max(0.25, Math.abs(Math.cos(turn * 0.7))), 0.75)
  }
}

/** Luciérnagas que se prenden y se apagan (Bosque maldito) */
const FIREFLIES = 26
function drawFireflies(batch: Batch, clock: number, camX: number, camY: number, width: number, height: number): void {
  const cell = glowCell(batch, 'luciernaga', '150, 255, 170')
  const w = width + 60
  const h = height + 60
  for (let i = 0; i < FIREFLIES; i++) {
    const seed = fract(Math.sin(i * 12.9898) * 43758.5453)
    const lit = Math.sin(clock * (0.7 + seed) + i * 2.4)
    if (lit <= 0) continue
    const x = camX - 30 + wrap(seed * w * 5 + Math.sin(clock * 0.5 + i) * 46 - camX, w)
    const y = camY - 30 + wrap(i * 131.7 + Math.cos(clock * 0.37 + i * 1.7) * 38 - camY, h)
    const size = 11 + seed * 9
    batch.rect(cell, x - size / 2, y - size / 2, size, size, lit, 1)
  }
}

/** Fuegos fatuos: llamitas verdes que flotan despacio (Pantano de las Ánimas) */
const WISPS = 9
function drawWisps(batch: Batch, image: HTMLImageElement, clock: number, camX: number, camY: number, width: number, height: number): void {
  if (!image.complete || !image.naturalWidth) return
  const halo = glowCell(batch, 'fatuo', '90, 255, 190')
  const w = width + 120
  const h = height + 160
  for (let i = 0; i < WISPS; i++) {
    const seed = fract(Math.sin(i * 41.317 + 3) * 43758.5453)
    const lit = Math.min(1, 0.35 + Math.sin(clock * (0.35 + seed * 0.3) + i * 1.9))
    if (lit <= 0) continue
    const x = camX - 60 + wrap(seed * w * 7 + Math.sin(clock * 0.31 + i * 2.1) * 90 - camX, w)
    const y = camY - 40 + wrap(i * 233.1 + Math.cos(clock * 0.43 + i) * 50 - camY, h)
    const frame = Math.floor(clock * 5 + i) % 2
    const cell = batch.cell(`fatuo${frame}`, 36, 45, (c) => c.drawImage(image, frame * 144, 0, 144, 180, 0, 0, 36, 45))
    batch.rect(halo, x - 55, y - 50, 110, 110, lit * 0.75, 1)
    batch.rect(cell, x - 18, y - 24, 36, 45, lit * 0.85)
  }
}

/** Reflejos que se prenden y se apagan sobre el agua, siempre lejos de la orilla */
const SHIMMERS = 9
function drawShimmer(batch: Batch, ponds: Pond[], clock: number): void {
  if (!ponds.length) return
  const cell = batch.cell('reflejo', 90, 10, (c) => {
    const g = c.createLinearGradient(0, 0, 90, 0)
    g.addColorStop(0, 'rgba(150, 235, 215, 0)')
    g.addColorStop(0.5, 'rgba(170, 245, 225, 0.5)')
    g.addColorStop(1, 'rgba(150, 235, 215, 0)')
    c.fillStyle = g
    c.beginPath()
    c.ellipse(45, 5, 45, 1.8, 0, 0, Math.PI * 2)
    c.fill()
  })
  for (const p of ponds) {
    for (let i = 0; i < SHIMMERS; i++) {
      const cycle = clock * 0.23 + i * 0.37 + fract(p.x * 0.013)
      const turn = Math.floor(cycle)
      const k = cycle - turn
      const r1 = fract(Math.sin(p.x + i * 12.9898 + turn * 7.31) * 43758.5453)
      const r2 = fract(Math.sin(p.y + i * 78.233 + turn * 3.17) * 24634.6345)
      const angle = r1 * Math.PI * 2
      const far = shoreOf(p, angle) * 0.7 * Math.sqrt(r2)
      const wide = 50 + r2 * 50
      batch.rect(cell, p.x + Math.cos(angle) * far - wide / 2 + k * 10, p.y + Math.sin(angle) * far - 5, wide, 10, Math.sin(k * Math.PI) * 0.8, 1)
    }
  }
}

/**
 * Ahogado: camina con las dos piernas, y lo que tiene bajo el agua no se dibuja: se hunde de a poco al alejarse de la orilla. Al
 * salir empieza hundido entero y sube, primero la mano.
 */
function drawDrowned(batch: Batch, game: Game, sprites: Sprites, e: Enemy, cells: Cell[], cycle: number, mirror: 1 | -1, hurt: number): void {
  const look = ENEMY_LOOKS.ahogado
  const g = SHEET_GUTTER
  const big = e.elite ? ELITE.size : 1
  const footY = e.y + look.feet
  let sunk = sinking(e, depthAt(game, e.x, e.y + FEET, DROWNED_DEPTH.shore) * DROWNED_DEPTH.deep, game.clock)
  let frame = Math.floor(cycle) % DROWNED_WALK
  let wet = sunk > 1 ? 1 : 0
  if (e.aimAt !== undefined) {
    const k = Math.min(1, (game.clock - e.aimAt) / DROWNED.emerge)
    // (en tierra mojada, el charco se va secando al final)
    if (!wet) wet = Math.min(1, (1 - k) * 4)
    sunk += (DROWNED_DEPTH.start - sunk) * (1 - k) ** 1.3
    frame = DROWNED_WALK + Math.min(DROWNED_RISE - 1, Math.floor(k * DROWNED_RISE))
  }
  const water = wet ? drownedWater(batch, sprites.drownedWater) : null
  const w = DROWNED_WATER
  const turn = Math.floor(game.clock * w.fps + e.phase * w.frames) % w.frames
  // El eje del cuerpo está un poco atrás del medio del cuadro (los brazos van para adelante)
  const x = e.x - 5 * mirror
  if (water) batch.rect(water[turn], x - w.width / 2, footY - w.line - 2, w.width, w.height, wet)
  const cell = cells[frame]
  const ch = look.height + g * 2
  const shown = Math.max(0, look.height + g - 3 - sunk)
  const part = sunk > 1 ? { u: cell.u, v: cell.v, w: cell.w, h: (cell.h * shown) / ch } : cell
  batch.sprite(part, e.x, footY, 1, 0, mirror, (-look.width / 2 - g) * big, (-look.height - g + sunk) * big, (look.width + g * 2) * big, (sunk > 1 ? shown : ch) * big, 1, hurt)
  if (water) batch.rect(water[w.frames + turn], x - w.width / 2, footY - w.line - 2, w.width, w.height, wet)
}

/** Cuánto está hundido cada uno: al subirse a un muelle o bajar de él no pega un salto */
const sunkOf = new Map<number, { sunk: number; at: number }>()
function sinking(e: Enemy, to: number, clock: number): number {
  const was = sunkOf.get(e.id)
  if (!was || clock < was.at || clock - was.at > 0.5) {
    if (sunkOf.size > 2000) sunkOf.clear()
    sunkOf.set(e.id, { sunk: to, at: clock })
    return to
  }
  const most = (clock - was.at) * 110
  was.sunk += Math.max(-most, Math.min(most, to - was.sunk))
  was.at = clock
  return was.sunk
}

function drownedWater(batch: Batch, image: HTMLImageElement): Cell[] | null {
  wake(image)
  if (!image.complete || !image.naturalWidth) return null
  const known = batch.memo.get('agua-ahogado') as Cell[] | undefined
  if (known) return known
  const { frameWidth: fw, frameHeight: fh, width, height, frames } = DROWNED_WATER
  const list = Array.from({ length: frames * 2 }, (_, i) => batch.cell(`agua-ahogado${i}`, width, height, (c) => c.drawImage(image, (i % frames) * fw, i < frames ? 0 : fh, fw, fh, 0, 0, width, height)))
  batch.memo.set('agua-ahogado', list)
  return list
}

/** La Llorona flota y se inclina hacia donde va; para gritar se encoge tapándose la cara, la levanta y se estira temblando. Con poca vida se transparenta */
function drawWeeper(batch: Batch, game: Game, e: Enemy, cells: Cell[], walk: number, mirror: 1 | -1, hurt: number): void {
  const look = ENEMY_LOOKS.llorona
  const g = SHEET_GUTTER
  const t = game.clock + e.phase * 6
  let frame = walk
  let lean = 0.035 + 0.025 * Math.sin(t * 1.8)
  let tall = 1 + 0.012 * Math.sin(t * 2.6)
  let shake = 0
  if (e.aimAt !== undefined) {
    const since = game.clock - e.aimAt
    const { warn, stay } = WAIL
    if (since < warn * 0.5) {
      // Llora: los hombros suben y bajan
      frame = LLORONA_FLOAT + (Math.floor(since * 6) % 2)
      tall = 1 - 0.05 * Math.min(1, since * 5) + 0.012 * Math.sin(since * 26)
      lean = 0.05
    } else if (since < warn) {
      frame = LLORONA_FLOAT + 2 + (Math.floor(since * 8) % 2)
      const k = (since - warn * 0.5) / (warn * 0.5)
      tall = 0.95 + 0.07 * k
      lean = 0.05 - 0.1 * k
    } else {
      const k = (since - warn) / stay
      frame = LLORONA_FLOAT + 4 + (Math.floor(since * 13) % 3)
      tall = 1.02 + 0.07 * Math.max(0, 1 - k * 1.4)
      lean = -0.03
      if (!calm) shake = Math.sin(since * 95) * 2.2 * Math.max(0, 1 - k)
    }
  }
  const float = Math.sin(t * 1.8) * 6 - 6
  const width = (look.width + g * 2) * (2 - tall)
  batch.sprite(cells[frame], e.x + shake, e.y + look.feet + float, Math.cos(lean), Math.sin(lean) * mirror, mirror, -width / 2, (-look.height - g) * tall, width, (look.height + g * 2) * tall, faded(e) ? 0.45 + 0.1 * Math.sin(t * 5) : 1, hurt)
}

/** Grito de La Llorona: el óvalo rojo que se llena mientras avisa y después las ondas. Va debajo de todos */
function drawWails(batch: Batch, game: Game): void {
  if (!game.wails.length) return
  const { rx, ry, warn, stay } = WAIL
  // (se arman a la mitad y se estiran: son enormes)
  const oval = (key: string, paint: (c: CanvasRenderingContext2D) => void) =>
    batch.cell(key, rx + 6, ry + 6, (c) => {
      c.beginPath()
      c.ellipse(rx / 2 + 3, ry / 2 + 3, rx / 2, ry / 2, 0, 0, Math.PI * 2)
      paint(c)
    })
  const edge = (key: string, inside: string, line: string) =>
    oval(key, (c) => {
      c.fillStyle = inside
      c.fill()
      c.lineWidth = 2
      c.strokeStyle = line
      c.stroke()
    })
  const put = (cell: Cell, x: number, y: number, k: number, alpha: number, glow = 0) => batch.rect(cell, x - (rx + 6) * k, y - (ry + 6) * k, (rx * 2 + 12) * k, (ry * 2 + 12) * k, alpha, glow)
  for (const w of game.wails) {
    const t = game.clock - w.at
    if (t < 0) {
      const k = Math.min(1, Math.max(0, 1 + t / warn))
      put(edge('grito-borde', 'rgba(200, 30, 30, 0.2)', '#ff5a3c'), w.x, w.y, 1, Math.min(1, k * 5))
      put(oval('grito-relleno', (c) => {
        c.fillStyle = 'rgba(255, 80, 50, 0.34)'
        c.fill()
      }), w.x, w.y, k, 1)
    } else if (t < stay) {
      const wave = edge('grito-onda', 'rgba(150, 230, 235, 0.12)', '#d8fbff')
      for (let i = 0; i < (calm ? 1 : 3); i++) {
        const k = Math.min(1, t / (stay * 0.65) - i * 0.22)
        if (k > 0) put(wave, w.x, w.y, ease(k), (1 - t / stay) * (1 - i * 0.2), 1)
      }
    }
  }
}

/** Íconos por su archivo (se bajan recién cuando hacen falta) */
const icons = new Map<string, HTMLImageElement>()
function iconImage(src: string): HTMLImageElement {
  let image = icons.get(src)
  if (!image) icons.set(src, (image = Object.assign(new Image(), { src })))
  return image
}

/** Un ícono con un contorno parejo alrededor; mide `size` más `ICON_OUTLINE` de cada lado */
const RELIC_SIZE = 34
const ICON_OUTLINE = 4
function outlinedIcon(batch: Batch, image: HTMLImageElement, size: number, color: string): Cell | null {
  if (!image.complete || !image.naturalWidth) return null
  const full = size + ICON_OUTLINE * 2
  return batch.cell(`contorno-${image.src}`, full, full, (c) => {
    const shape = document.createElement('canvas')
    shape.width = image.naturalWidth
    shape.height = image.naturalHeight
    const ink = shape.getContext('2d')!
    ink.drawImage(image, 0, 0)
    ink.globalCompositeOperation = 'source-in'
    ink.fillStyle = color
    ink.fillRect(0, 0, shape.width, shape.height)
    c.imageSmoothingQuality = 'high'
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      c.drawImage(shape, ICON_OUTLINE + Math.cos(a) * 2.4, ICON_OUTLINE + Math.sin(a) * 2.4, size, size)
    }
    c.drawImage(image, ICON_OUTLINE, ICON_OUTLINE, size, size)
  })
}

/**
 * Lo que dio un signo de pregunta, sobre la cabeza de quien lo juntó: el signo gira cada vez más rápido, se abre con un destello y sube
 * el arma o la pasiva con el nivel al que llegó.
 */
function drawFind(ctx: CanvasRenderingContext2D, find: Player['finds'][number], x: number, y: number, since: number, sprites: Sprites): void {
  if (since < 0 || since >= FIND_TIME) return
  if (find.mastery) {
    // Maestría: solo el ícono que sube y se apaga
    const k = since / masteryFind(find)
    const image = iconImage(PASSIVES[find.id as PassiveId].icon)
    if (k >= 1 || !image.complete || !image.naturalWidth) return
    const at = y - (PLAYER_HEIGHT - PLAYER_FEET) - 34 - 26 * ease(k)
    ctx.save()
    ctx.globalAlpha = Math.min(1, (1 - k) / 0.4)
    ctx.imageSmoothingQuality = 'high'
    ctx.shadowColor = '#ffdf7e'
    ctx.shadowBlur = 5 * sprites.dpr
    for (let i = 0; i < 3; i++) ctx.drawImage(image, x - 46, at - 14, 28, 28)
    ctx.shadowColor = 'transparent'
    ctx.font = `700 14px Cinzel, 'Times New Roman', serif`
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 4
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)'
    ctx.fillStyle = '#ffe39a'
    ctx.strokeText('+1 Maestría', x - 14, at)
    ctx.fillText('+1 Maestría', x - 14, at)
    if (find.full) {
      ctx.textAlign = 'center'
      ctx.strokeText('Maestría de armadura al máximo', x, at - 24)
      ctx.fillText('Maestría de armadura al máximo', x, at - 24)
    }
    ctx.restore()
    return
  }
  const top = y - (PLAYER_HEIGHT - PLAYER_FEET) - 62
  ctx.save()
  const info = find.id === 'monedas' ? null : find.id in PASSIVES ? PASSIVES[find.id as PassiveId] : WEAPONS[find.id as WeaponId]
  // (se pide ya: mientras gira el «?» termina de bajar)
  const image = info ? iconImage(info.icon) : sprites.coin
  if (since < FIND_OPEN) {
    const k = since / FIND_OPEN
    const side = (sprites.chest.width / sprites.dpr) * (0.8 + 0.5 * k)
    ctx.translate(x, y - 8 + (top - y + 8) * ease(Math.min(1, k * 1.6)))
    ctx.scale(calm ? 1 : Math.cos(k * k * Math.PI * 6), 1)
    ctx.drawImage(sprites.chest, -side / 2, -side / 2, side, side)
    ctx.restore()
    return
  }
  const t = (since - FIND_OPEN) / (FIND_TIME - FIND_OPEN)
  const alpha = Math.min(1, (1 - t) / 0.25)
  ctx.translate(x, top - 14 * ease(t))
  // El destello: rayos que giran y un aro que se abre
  const burst = Math.min(1, t / 0.3)
  if (!low && !calm) {
    ctx.save()
    ctx.globalAlpha = alpha * 0.6
    ctx.rotate(since * 0.9)
    ctx.fillStyle = 'rgba(255, 214, 120, 0.5)'
    for (let i = 0; i < 10; i++) {
      ctx.rotate((Math.PI * 2) / 10)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(-6, -54 * ease(burst))
      ctx.lineTo(6, -54 * ease(burst))
      ctx.fill()
    }
    ctx.restore()
  }
  if (burst < 1) {
    ctx.strokeStyle = `rgba(255, 236, 180, ${1 - burst})`
    ctx.lineWidth = 6 * (1 - burst) + 1
    ctx.beginPath()
    ctx.arc(0, 0, 18 + 52 * ease(burst), 0, Math.PI * 2)
    ctx.stroke()
  }
  const coins = find.id === 'monedas'
  ctx.globalAlpha = alpha
  // El ícono salta al aparecer
  const pop = burst < 1 ? 0.4 + 0.6 * ease(burst) + 0.25 * Math.sin(burst * Math.PI) : 1
  if (image.complete && image.naturalWidth) {
    const size = (coins ? 38 : 50) * pop
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, -size / 2, -size / 2, size, size)
  }
  ctx.font = `700 15px Cinzel, 'Times New Roman', serif`
  ctx.textAlign = 'center'
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)'
  ctx.fillStyle = '#ffe39a'
  const text = info ? `${info.name} · Nv. ${find.level}` : `+${find.level} monedas`
  ctx.strokeText(text, 0, -36)
  ctx.fillText(text, 0, -36)
  ctx.restore()
}

/** La flecha del cazador en el mapa */
const SHOT_ART = { width: 58, height: 15 }
/** El dibujo de las raíces: lado de cada cuadro en el mapa y a qué altura (desde abajo) queda el centro del óvalo */
const ROOT_ART = { size: ROOTS.rx * 2.06, base: 41 }
/** Raíces del Árbol maldito: el óvalo rojo que se llena mientras avisa y después las raíces. Van debajo de todos */
function drawRoots(batch: Batch, game: Game, sprites: Sprites): void {
  if (!game.roots.length) return
  const { rx, ry, warn, stay } = ROOTS
  const image = wake(sprites.roots)
  const side = image.naturalHeight
  const frame = (i: number): Cell | null => (side ? batch.cell(`raices-${i}`, ROOT_ART.size, ROOT_ART.size, (c) => c.drawImage(image, i * side, 0, side, side, 0, 0, ROOT_ART.size, ROOT_ART.size)) : null)
  const oval = (key: string, paint: (c: CanvasRenderingContext2D) => void) =>
    batch.cell(key, rx * 2 + 6, ry * 2 + 6, (c) => {
      c.beginPath()
      c.ellipse(rx + 3, ry + 3, rx, ry, 0, 0, Math.PI * 2)
      paint(c)
    })
  const ring = oval('raices-borde', (c) => {
    c.fillStyle = 'rgba(200, 30, 30, 0.22)'
    c.fill()
    c.lineWidth = 3
    c.strokeStyle = '#ff5a3c'
    c.stroke()
  })
  const fill = oval('raices-relleno', (c) => {
    c.fillStyle = 'rgba(255, 80, 50, 0.42)'
    c.fill()
  })
  for (const r of game.roots) {
    const t = game.clock - r.at
    const put = (i: number, alpha: number) => {
      const cell = frame(i)
      if (cell) batch.rect(cell, r.x - ROOT_ART.size / 2, r.y + ROOT_ART.base - ROOT_ART.size, ROOT_ART.size, ROOT_ART.size, alpha)
    }
    if (t < 0) {
      const k = Math.min(1, Math.max(0, 1 + t / warn))
      put(0, k * 0.85)
      batch.rect(ring, r.x - rx - 3, r.y - ry - 3, rx * 2 + 6, ry * 2 + 6, Math.min(1, k * 5))
      batch.rect(fill, r.x - (rx + 3) * k, r.y - (ry + 3) * k, (rx * 2 + 6) * k, (ry * 2 + 6) * k)
    } else if (t < stay) put(t < 0.08 ? 1 : t < 0.55 ? 2 : 3, t < 0.7 ? 1 : 1 - (t - 0.7) / (stay - 0.7))
  }
}

/** Niebla baja, debajo de los enemigos (Teodelina y el Bosque maldito) */
const FOGS = 7
function drawFog(batch: Batch, clock: number, camX: number, camY: number, width: number, height: number, color = '176, 192, 206'): void {
  const cell = glowCell(batch, 'niebla', color)
  for (let i = 0; i < FOGS; i++) {
    const seed = fract(Math.sin(i * 78.233) * 24634.6345)
    const fw = 620 + seed * 380
    const fh = fw * 0.36
    const w = width + fw
    const h = height + fh
    const x = camX - fw + wrap(i * 431 + (calm ? 0 : clock * (9 + seed * 12)) - camX * 0.92, w)
    const y = camY - fh + wrap(i * 263 - camY * 0.92, h)
    batch.rect(cell, x, y, fw, fh, 0.34 + seed * 0.14)
  }
}

/** Polvo que flota en la luz de candelabros y braseros (Castillo) */
function drawMotes(batch: Batch, lights: { x: number; y: number; size: number; seed: number }[], clock: number, camX: number, camY: number, width: number, height: number): void {
  if (!lights.length) return
  const cell = glowCell(batch, 'mota', '255, 210, 140')
  for (const l of lights) {
    if (l.x < camX - 90 || l.x > camX + width + 90 || l.y < camY - 90 || l.y > camY + height + 90) continue
    for (let i = 0; i < 6; i++) {
      const r = fract(Math.sin(l.seed + i * 12.9898) * 43758.5453)
      const k = fract(clock * (0.09 + r * 0.06) + r * 7)
      const x = l.x + (r - 0.5) * 110 + Math.sin(clock * 0.8 + i * 2 + l.seed) * 10
      batch.rect(cell, x - 4, l.y + 45 - k * 110, 8, 8, Math.sin(k * Math.PI), 1)
    }
  }
}

/** Polvo que levantan los que corren: dónde y cuándo salió cada nube (solo se ve, no es parte de la partida) */
const DUST = { every: 0.13, time: 0.5, max: 60 }
let dust: { x: number; y: number; at: number; side: number }[] = []
const lastDust = new WeakMap<Player, number>()
function drawDust(batch: Batch, game: Game): void {
  // Otra partida: el reloj volvió a empezar
  if (dust.length && dust[dust.length - 1].at > game.clock) dust = []
  for (const p of game.players) {
    if (!p.moving || p.down || Math.abs(game.clock - (lastDust.get(p) ?? -1)) < DUST.every) continue
    lastDust.set(p, game.clock)
    if (dust.length < DUST.max) dust.push({ x: p.x - p.dirX * 8, y: p.y + PLAYER_FEET - 3, at: game.clock, side: dust.length % 2 ? 1 : -1 })
  }
  if (!dust.length) return
  dust = dust.filter((d) => game.clock - d.at < DUST.time)
  const cell = glowCell(batch, 'polvo', '214, 200, 172')
  for (const d of dust) {
    const k = (game.clock - d.at) / DUST.time
    const size = 12 + 20 * k
    batch.rect(cell, d.x + d.side * 5 - size / 2, d.y - 7 * k - size * 0.35, size, size * 0.7, 0.75 * (1 - k))
  }
}

/**
 * Imán recién tomado y jugadores que se levantan: se nota por lo que cambió de un cuadro al otro, así en red el invitado
 * lo ve igual sin que la foto diga nada más.
 */
interface Pulse {
  kind: 'iman' | 'revivir'
  /** De quién sale: la onda y el haz lo siguen */
  id: string
  at: number
}
const WAVE_TIME = 0.75
const RISE_TIME = 1.2
let pulses: Pulse[] = []
let shownMagnets: { x: number; y: number }[] = []
let watchedAt = 0
const shownPlayers = new Map<string, { down: boolean; shield: number }>()
function watchPlayers(game: Game): void {
  const { clock, magnets, players } = game
  // Otra partida: lo de la anterior no cuenta
  if (clock < watchedAt || clock > watchedAt + 5) {
    pulses = []
    shownMagnets = []
    shownPlayers.clear()
  }
  watchedAt = clock
  if (magnets.length < shownMagnets.length) {
    for (const old of shownMagnets) {
      if (magnets.some((m) => Math.abs(m.x - old.x) < 40 && Math.abs(m.y - old.y) < 40)) continue
      const near = players.find((p) => !p.down && Math.abs(p.x - old.x) < 90 && Math.abs(p.y - old.y) < 90)
      if (near) pulses.push({ kind: 'iman', id: near.id, at: clock })
    }
  }
  shownMagnets = magnets.map((m) => ({ x: m.x, y: m.y }))
  for (const p of players) {
    const before = shownPlayers.get(p.id)
    // De pie otra vez, o la Tumba bendita que lo levanta en el momento
    if (before && !p.down && (before.down || p.shieldUntil > before.shield)) pulses.push({ kind: 'revivir', id: p.id, at: clock })
    shownPlayers.set(p.id, { down: p.down, shield: p.shieldUntil })
  }
  if (pulses.length) pulses = pulses.filter((o) => clock - o.at < (o.kind === 'iman' ? WAVE_TIME : RISE_TIME))
}

/** Ondas en el suelo, debajo de todo lo que camina: la del imán llega hasta el borde de la pantalla y la de levantarse es corta */
function drawWaves(ctx: CanvasRenderingContext2D, game: Game): void {
  for (const o of pulses) {
    const p = game.players.find((q) => q.id === o.id)
    if (!p) continue
    const magnet = o.kind === 'iman'
    const k = (game.clock - o.at) / WAVE_TIME
    ctx.save()
    ctx.translate(p.x, p.y + PLAYER_FEET - 4)
    ctx.scale(1, 0.62)
    // Dos aros, el segundo un poco atrás
    for (const late of [0, 0.18]) {
      const t = (k - late) / (1 - late)
      if (t <= 0 || t >= 1) continue
      const r = 20 + (magnet ? 640 : 150) * ease(t)
      const fade = (1 - t) * (late ? 0.5 : 1)
      const color = magnet ? '150, 205, 255' : '255, 222, 140'
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(${color}, ${(0.22 * fade).toFixed(3)})`
      ctx.lineWidth = 22 * (1 - t * 0.5)
      ctx.stroke()
      ctx.strokeStyle = `rgba(${color}, ${(0.9 * fade).toFixed(3)})`
      ctx.lineWidth = 4
      ctx.stroke()
    }
    ctx.restore()
  }
}

/** Haz de luz sobre el que se levanta, con chispas que suben */
function drawRises(batch: Batch, game: Game): void {
  for (const o of pulses) {
    const p = o.kind === 'revivir' && game.players.find((q) => q.id === o.id)
    if (!p) continue
    const k = (game.clock - o.at) / RISE_TIME
    const alpha = Math.min(1, k / 0.1) * (1 - k) * (calm ? 0.4 : 1)
    const feet = p.y + PLAYER_FEET
    const tall = 260 * ease(Math.min(1, k / 0.25))
    const wide = 92 * (1 - k * 0.6)
    batch.rect(beamCell(batch), p.x - wide / 2, feet - tall, wide, tall, alpha, 1)
    batch.rect(glowCell(batch, 'brillo-cofre', '255, 214, 120'), p.x - 80, feet - 40, 160, 80, alpha, 1)
    if (!decor || calm) continue
    const spark = batch.cell('destello', 24, 24, paintSpark)
    for (let i = 0; i < 12; i++) {
      const r = fract(Math.sin(o.at + i * 12.9898) * 43758.5453)
      const s = (7 + r * 9) * (1 - k)
      batch.rect(spark, p.x + (r - 0.5) * 64 - s / 2, feet - ease(k) * (60 + ((i * 37) % 130)) - s / 2, s, s, alpha, 1)
    }
  }
}

/** Haz dorado que sube del suelo: angosto y fuerte en el medio, se pierde hacia arriba */
const beamCell = (batch: Batch): Cell =>
  batch.cell('rayo-cofre', 48, 160, (c) => {
    for (let x = 0; x < 48; x++) {
      const side = 1 - Math.abs(x - 23.5) / 24
      const g = c.createLinearGradient(0, 0, 0, 160)
      g.addColorStop(0, 'rgba(255, 222, 140, 0)')
      g.addColorStop(1, `rgba(255, 222, 140, ${(0.75 * side * side).toFixed(3)})`)
      c.fillStyle = g
      c.fillRect(x, 0, 1, 160)
    }
  })

/** Signos de pregunta recién abiertos: se nota porque desapareció uno que estaba al lado de un jugador */
const OPENING_TIME = 0.8
let openings: { x: number; y: number; at: number }[] = []
let shownChests: { x: number; y: number }[] = []
function drawOpenings(batch: Batch, game: Game): void {
  const { chests, clock } = game
  if (openings.length && openings[openings.length - 1].at > clock) openings = []
  if (chests.length < shownChests.length) {
    for (const old of shownChests) {
      if (chests.some((c) => c.x === old.x && c.y === old.y)) continue
      if (game.players.some((p) => Math.abs(p.x - old.x) < CHEST_PICKUP + 50 && Math.abs(p.y - old.y) < CHEST_PICKUP + 50)) openings.push({ x: old.x, y: old.y, at: clock })
    }
  }
  if (chests.length !== shownChests.length || chests[0]?.x !== shownChests[0]?.x) shownChests = chests.map((c) => ({ x: c.x, y: c.y }))
  if (!openings.length) return
  openings = openings.filter((o) => clock - o.at < OPENING_TIME)
  const beam = beamCell(batch)
  const glow = glowCell(batch, 'brillo-cofre', '255, 214, 120')
  const spark = batch.cell('destello', 24, 24, paintSpark)
  for (const o of openings) {
    const k = (clock - o.at) / OPENING_TIME
    const alpha = Math.min(1, k / 0.12) * (1 - k)
    const tall = 190 * ease(Math.min(1, k / 0.35))
    batch.rect(beam, o.x - 30, o.y + 14 - tall, 60, tall, alpha, 1)
    const size = 60 + 110 * ease(k)
    batch.rect(glow, o.x - size / 2, o.y + 8 - size * 0.25, size, size * 0.5, alpha, 1)
    if (!decor || calm) continue
    for (let i = 0; i < 9; i++) {
      const r = fract(Math.sin(o.x + i * 12.9898) * 43758.5453)
      const s = (6 + r * 9) * (1 - k)
      batch.rect(spark, o.x + (r - 0.5) * 70 - s / 2, o.y - ease(k) * (50 + ((i * 37) % 90)) - s / 2, s, s, alpha, 1)
    }
  }
}
/** Cuántos números de daño se dibujan como mucho (los más nuevos) */
const MAX_NUMBERS = 45
const MAX_NUMBERS_LOW = 25
/** Texto de cada cantidad ya armado (`toLocaleString` es lento para hacerlo en cada cuadro) */
const hitTexts = new Map<number, string>()
function hitText(amount: number): string {
  // Lo que se ve: con un decimal por debajo de 10, entero desde ahí (ver `formatHit`)
  const shown = amount < 10 ? Math.round(amount * 10) / 10 : Math.round(amount)
  let text = hitTexts.get(shown)
  if (text === undefined) {
    if (hitTexts.size >= 5000) hitTexts.clear()
    hitTexts.set(shown, (text = formatHit(amount)))
  }
  return text
}

/** Cada cifra, por un lado su borde y por otro su relleno: primero van todos los bordes, así ninguno tapa la cifra de al lado */
interface Glyph {
  edge: Cell
  fill: Cell
  /** Lo que ocupa en el renglón, y el tamaño de su dibujo (con aire para el borde) */
  advance: number
  width: number
  height: number
}
const GLYPH_PAD = 3
function glyphOf(batch: Batch, char: string, crit: boolean): Glyph {
  const key = (crit ? 'c' : 'n') + char
  const cached = batch.memo.get(key) as Glyph | undefined
  if (cached) return cached
  const size = crit ? 19 : 14
  const font = `700 ${size}px Georgia, serif`
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = font
  const advance = measure.measureText(char).width
  const width = Math.ceil(advance) + GLYPH_PAD * 2
  const height = Math.ceil(size * 1.5)
  const paint = (edge: boolean) => (c: CanvasRenderingContext2D) => {
    c.font = font
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = 3
    c.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    c.fillStyle = crit ? '#ffcf4a' : '#f6ead0'
    if (edge) c.strokeText(char, GLYPH_PAD, height / 2)
    else c.fillText(char, GLYPH_PAD, height / 2)
  }
  const glyph = { edge: batch.cell(`${key}-borde`, width, height, paint(true)), fill: batch.cell(`${key}-relleno`, width, height, paint(false)), advance, width, height }
  batch.memo.set(key, glyph)
  return glyph
}
const CRIT_FLASH_TIME = 0.18
const formatHit = (n: number) => (n < 10 ? n.toLocaleString('es-AR', { maximumFractionDigits: 1 }) : Math.round(n).toLocaleString('es-AR'))

/**
 * Golpes recientes: el destello de cada crítico (una estrella dorada que se abre y se apaga) y, si están prendidos, los
 * números de daño, que suben y se apagan; los críticos, más grandes y dorados.
 */
interface DamageNumber {
  x: number
  y: number
  amount: number
  crit: boolean
  at: number
  who?: number
  /** Nació pegado a otro reciente: no se muestra, así no se enciman */
  hidden?: boolean
}
/** Lugar que ocupa cada número recién nacido (px a cada lado) y durante cuánto (s): otro ahí mismo no se muestra, salvo un crítico sobre uno común */
const NUMBER_ROOM = { x: 34, y: 17, time: 0.45 }
/** Los golpes comunes seguidos a un mismo enemigo se suman en un solo número durante este rato (segundos de partida) */
const JOIN_TIME = 0.35
/** En red el invitado no sabe a qué enemigo fue cada golpe: junta los que caen así de cerca (px) */
const JOIN_NEAR = 14
let damageNumbers: DamageNumber[] = []
let numbersOf: Game | null = null
function joinHits(game: Game): DamageNumber[] {
  if (numbersOf !== game) {
    numbersOf = game
    damageNumbers = []
  }
  let gone = 0
  while (gone < damageNumbers.length && game.clock - damageNumbers[gone].at >= HIT_TIME) gone++
  if (gone) damageNumbers.splice(0, gone)
  // Los nuevos están al final (en red pueden llegar apenas desordenados): se corta después de varios ya vistos
  const hits = game.hits
  let from = hits.length
  for (let seen = 0; from > 0 && seen < 24; from--) seen = hits[from - 1].shown ? seen + 1 : 0
  for (let i = from; i < hits.length; i++) {
    const h = hits[i]
    if (h.shown) continue
    h.shown = true
    let same: DamageNumber | undefined
    if (!h.crit) {
      for (let j = damageNumbers.length - 1; j >= 0 && !same; j--) {
        const d = damageNumbers[j]
        if (h.at - d.at > JOIN_TIME) break
        if (!d.crit && (h.who !== undefined ? d.who === h.who : Math.abs(d.x - h.x) <= JOIN_NEAR && Math.abs(d.y - h.y) <= JOIN_NEAR)) same = d
      }
    }
    if (same) {
      same.amount += h.amount
      continue
    }
    let hidden = false
    for (let j = damageNumbers.length - 1; j >= 0 && !hidden; j--) {
      const d = damageNumbers[j]
      if (h.at - d.at > NUMBER_ROOM.time) break
      hidden = !d.hidden && (d.crit || !h.crit) && Math.abs(d.x - h.x) < NUMBER_ROOM.x && Math.abs(d.y - h.y) < NUMBER_ROOM.y
    }
    damageNumbers.push({ x: h.x, y: h.y, amount: h.amount, crit: h.crit, at: h.at, who: h.who, ...(hidden ? { hidden } : {}) })
  }
  return damageNumbers
}

function drawHits(ctx: CanvasRenderingContext2D, batch: Batch, game: Game, camX: number, camY: number, width: number, height: number, numbers: boolean, dpr: number) {
  const hits = game.hits
  if (!hits.length) return
  batch.begin(camX, camY, dpr)
  // Destellos de crítico: la estrella y su centro, dibujados a su tamaño más grande
  const star = batch.cell('estrella', 66, 66, (c) => {
    c.fillStyle = 'rgba(255, 220, 120, 0.9)'
    c.beginPath()
    for (let j = 0; j < 8; j++) {
      const len = j % 2 === 0 ? 32 : 32 * 0.32
      c.lineTo(33 + Math.cos((j * Math.PI) / 4) * len, 33 + Math.sin((j * Math.PI) / 4) * len)
    }
    c.fill()
  })
  const core = batch.cell('estrella-centro', 12, 12, (c) => {
    c.fillStyle = 'rgba(255, 255, 240, 0.9)'
    c.beginPath()
    c.arc(6, 6, 5, 0, Math.PI * 2)
    c.fill()
  })
  const glow = low ? 0 : 1
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i]
    const age = game.clock - h.at
    if (age >= CRIT_FLASH_TIME) break
    if (calm || !h.crit || age < 0 || h.x < camX - 40 || h.x > camX + width + 40 || h.y < camY - 40 || h.y > camY + height + 40) continue
    const k = age / CRIT_FLASH_TIME
    const s = (66 * (10 + 22 * k)) / 32
    batch.sprite(star, h.x, h.y, Math.cos(h.at * 7), Math.sin(h.at * 7), 1, -s / 2, -s / 2, s, s, 1 - k, 0, glow)
    const c = 12 * (1 - k)
    batch.sprite(core, h.x, h.y, 1, 0, 1, -c / 2, -c / 2, c, c, 1 - k, 0, glow)
  }
  if (numbers) {
    let drawn = 0
    const most = low ? MAX_NUMBERS_LOW : MAX_NUMBERS
    const joined = joinHits(game)
    for (let i = joined.length - 1; i >= 0 && drawn < most; i--) {
      const h = joined[i]
      const age = game.clock - h.at
      if (age >= HIT_TIME) break
      if (h.hidden || age < 0 || h.x < camX - 40 || h.x > camX + width + 40 || h.y < camY - 40 || h.y > camY + height + 40) continue
      drawn++
      const k = age / HIT_TIME
      const rise = 30 * (1 - (1 - k) ** 2)
      const jitter = ((h.at * 1000 + (h.who ?? 0) + (h.crit ? 9 : 0)) % 17) - 8
      const pop = numberScale * (h.crit && !calm ? 1 + 0.35 * Math.max(0, 1 - age / 0.12) : 1)
      const alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4
      const text = hitText(h.amount)
      let long = 0
      for (let c = 0; c < text.length; c++) long += glyphOf(batch, text[c], h.crit).advance
      for (let pass = 0; pass < 2; pass++) {
        let x = h.x + jitter - (long * pop) / 2
        for (let c = 0; c < text.length; c++) {
          const glyph = glyphOf(batch, text[c], h.crit)
          batch.rect(pass ? glyph.fill : glyph.edge, x - GLYPH_PAD * pop, h.y - rise - (glyph.height * pop) / 2, glyph.width * pop, glyph.height * pop, alpha)
          x += glyph.advance * pop
        }
      }
    }
  }
  batch.flush(ctx)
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
function drawOrbits(batch: Batch, game: Game, p: Player, sprites: Sprites) {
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
    // El haz: una línea de luz con los bordes suaves
    const beam = batch.cell(`haz-${id}`, 8, 4, (c) => {
      c.fillStyle = `rgb(${trail.color})`
      c.fillRect(0, 1, 8, 2)
    })
    const full = Math.round(orbit.size * ORB_ART[id])
    const art = batch.cell(`${id}${full}`, full, full, (c) => c.drawImage(image, 0, 0, full, full))
    for (let i = 0; i < orbit.count; i++) {
      const head = age * orbit.speed + (i * Math.PI * 2) / orbit.count
      // Haz: tramos de arco cada vez más finos y apagados
      const points = Array.from({ length: steps + 1 }, (_, k) => {
        const a = head + (back * k) / steps
        return { x: cx + Math.cos(a) * orbit.radius, y: cy + Math.sin(a) * orbit.radius }
      })
      const fade = (k: number) => 1 - k / steps
      batch.ribbon(beam, points, (k) => (2.2 * fade(k) + 0.4) * scale, (k) => 0.55 * fade(k) * fade(k) * scale * fx, low ? 0 : 1)
      // El orbe, un poco transparente
      const at = orbPosition(orbit, i, age)
      batch.sprite(art, cx + at.x, cy + at.y, Math.cos(turn), Math.sin(turn), 1, -side / 2, -side / 2, side, side, fx * ORB_ALPHA)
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
/** Hojas de personajes con el borde claro ya hecho (se arma una vez por hoja) */
/** Margen de cada cuadro en la hoja con borde, y ancho de la celda (en píxeles de la hoja) */
const OUTLINE_MARGIN = 5
const outlineCell = (frameWidth: number) => Math.ceil(frameWidth) + OUTLINE_MARGIN * 2
/** De una celda a la siguiente: con aire, porque al achicar la hoja el navegador mezcla con lo de al lado */
const outlineStep = (frameWidth: number) => outlineCell(frameWidth) + 16
const outlined = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()
function outlinedPlayer(sheet: HTMLCanvasElement, frameWidth: number): HTMLCanvasElement {
  const ready = outlined.get(sheet)
  if (ready) return ready
  const shape = document.createElement('canvas')
  const out = document.createElement('canvas')
  // Cada cuadro va en su propia celda con margen: los personajes que ocupan todo el ancho (el Cuervo) no pierden el borde
  const cell = outlineStep(frameWidth)
  const frames = Math.round(sheet.width / frameWidth)
  // Solo las columnas enteras (la del medio la comparten dos cuadros) y en un lugar entero: con decimales, el navegador
  // promedia con la columna de al lado, que es del vecino. Lo que se corre se compensa al dibujar.
  const copy = (to: CanvasRenderingContext2D, f: number) => {
    const left = Math.ceil(f * frameWidth)
    const width = Math.floor((f + 1) * frameWidth) - left
    to.drawImage(sheet, left, 0, width, FRAME_HEIGHT, f * cell + OUTLINE_MARGIN, OUTLINE_MARGIN, width, FRAME_HEIGHT)
  }
  shape.width = out.width = frames * cell
  shape.height = out.height = FRAME_HEIGHT + OUTLINE_MARGIN * 2
  const s = shape.getContext('2d', { willReadFrequently: true })!
  for (let f = 0; f < frames; f++) copy(s, f)
  // Los píxeles casi invisibles no llevan borde: las pasadas de abajo los sumarían hasta que se vieran
  const pixels = s.getImageData(0, 0, shape.width, shape.height)
  for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] < 40) pixels.data[i] = 0
  s.putImageData(pixels, 0, 0)
  s.globalCompositeOperation = 'source-in'
  s.fillStyle = '#fff3cf'
  s.fillRect(0, 0, shape.width, shape.height)
  const c = out.getContext('2d')!
  // Grosor de un píxel y medio en pantalla
  const thick = (1.5 * FRAME_WIDTH) / PLAYER_WIDTH
  for (let k = 0; k < 12; k++) c.drawImage(shape, Math.cos((k * Math.PI) / 6) * thick, Math.sin((k * Math.PI) / 6) * thick)
  for (let f = 0; f < frames; f++) copy(c, f)
  outlined.set(sheet, out)
  return out
}

const drains = new Map<string, Drain>()
function drawPlayer(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites, p: Player, sheet: HTMLCanvasElement | null, camX: number, camY: number, named: boolean): void {
  const { dpr } = sprites
  const view = game.player.view
  // El propio queda en píxeles enteros de la pantalla: si no, tiembla al caminar. Los demás van con el suelo.
  const px = named ? p.x : camX + Math.round((p.x - view.x) * dpr) / dpr
  const py = named ? p.y : camY + Math.round((p.y - view.y) * dpr) / dpr
  drawShadow(ctx, px, py + PLAYER_FEET - 2)
  const barY = py + PLAYER_FEET - PLAYER_HEIGHT - 8
  ctx.fillStyle = '#263b2a'
  ctx.fillRect(px - 26, barY, 52, 7)
  ctx.fillStyle = '#c9c1b4'
  ctx.fillRect(px - 25, barY + 1, 50, 5)
  const fill = Math.max(0, Math.min(50, p.down ? 50 * p.revive : (50 * p.health) / maxHealth(p)))
  // Lo que se acaba de perder: un tramo de otro color que baja después del golpe
  if (!low && !calm && !p.down) {
    let trail = drains.get(p.id)
    if (!trail) drains.set(p.id, (trail = newDrain(fill / 50, game.clock)))
    const lost = drain(trail, fill / 50, game.clock) * 50 - fill
    if (lost > 0.3) {
      ctx.fillStyle = safeColors ? '#ff9a3a' : '#e2452f'
      ctx.fillRect(px - 25 + fill, barY + 1, lost, 5)
    }
  } else drains.delete(p.id)
  if (fill > 0) {
    const g = ctx.createLinearGradient(px - 25, 0, px - 25 + fill, 0)
    g.addColorStop(0, p.down ? '#b8862b' : safeColors ? '#1c5fb8' : '#218447')
    g.addColorStop(1, p.down ? '#ffd36a' : safeColors ? '#5aa8ff' : '#57c76f')
    ctx.fillStyle = g
    ctx.fillRect(px - 25, barY + 1, fill, 5)
  }
  // Cerveza de Manatitood: una barra ámbar que se vacía mientras dura
  const drunk = drunkLeft(p, game.clock)
  if (drunk > 0) {
    ctx.fillStyle = '#3a2508'
    ctx.fillRect(px - 26, barY + 7, 52, 5)
    ctx.fillStyle = '#ffb52e'
    ctx.fillRect(px - 25, barY + 8, (50 * drunk) / BEER.time, 3)
  }
  if (named) {
    // Como el nombre propio (`.game-player-identity` en styles.css): claro con un borde oscuro; los compañeros, celestes
    ctx.save()
    ctx.font = nameFont(touchInUse() ? 24 : 17)
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    ctx.lineWidth = touchInUse() ? 6 : 4.5
    ctx.strokeStyle = NAME_EDGE
    ctx.fillStyle = '#c4e9ff'
    ctx.strokeText(p.name, px, py - 59)
    ctx.fillText(p.name, px, py - 59)
    ctx.restore()
  }

  if (!sheet) return
  // Tomando cerveza: sus propios cuadros, más anchos
  const sip = drinkingFor(p, game.clock)
  const drink = sip >= 0 ? drinkSheetOf(sheet) : undefined
  if (drink) sheet = drink
  const fw = drink ? DRINK_WIDTH : FRAME_WIDTH
  const wide = (PLAYER_WIDTH * fw) / FRAME_WIDTH
  const axis = PLAYER_AXIS + (drink ? (PLAYER_WIDTH * DRINK_PAD) / FRAME_WIDTH : 0)
  const frame = drink ? drinkFrame(sip) : p.moving ? 1 + (Math.floor(game.clock * WALK_FPS) % WALK_FRAMES) : 0
  ctx.save()
  ctx.translate(px, py + PLAYER_FEET)
  ctx.scale(p.facing, 1)
  ctx.imageSmoothingQuality = 'high'
  if (p.down) ctx.globalAlpha = 0.45
  // Recién resucitado (Tumba bendita): parpadea mientras no recibe daño
  else if (game.clock < p.shieldUntil) ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(game.clock * 14))
  // El de esta pantalla lleva un borde claro, para no perderlo de vista entre los enemigos
  if (outline && p === game.player) {
    const k = PLAYER_WIDTH / FRAME_WIDTH
    const v = PLAYER_HEIGHT / FRAME_HEIGHT
    const h = FRAME_HEIGHT + OUTLINE_MARGIN * 2
    const shift = Math.ceil(frame * fw) - frame * fw
    ctx.drawImage(outlinedPlayer(sheet, fw), frame * outlineStep(fw), 0, outlineCell(fw), h, -axis + (shift - OUTLINE_MARGIN) * k, -PLAYER_HEIGHT - OUTLINE_MARGIN * v, outlineCell(fw) * k, h * v)
  } else ctx.drawImage(sheet, frame * fw, 0, fw, FRAME_HEIGHT, -axis, -PLAYER_HEIGHT, wide, PLAYER_HEIGHT)
  // Golpe recibido: el personaje entero se pone rojo y se va aclarando
  const hurt = (game.clock - redSince(p, game.clock)) / PLAYER_HURT_TIME
  if (!p.down && hurt >= 0 && hurt < 1) {
    let red = sprites.playerHurt.get(sheet)
    if (!red) {
      red = tintRed(sheet, sheet.width, sheet.height)
      sprites.playerHurt.set(sheet, red)
    }
    ctx.globalAlpha = 0.75 * (1 - hurt * hurt)
    ctx.drawImage(red, frame * fw, 0, fw, FRAME_HEIGHT, -axis, -PLAYER_HEIGHT, wide, PLAYER_HEIGHT)
  }
  ctx.restore()
}

/** Rodeado, los golpes no paran: entre un destello rojo y otro pasa este rato (s), así el personaje se sigue viendo */
const RED_REST = 0.7
const reds = new WeakMap<Player, number>()
/** Desde cuándo está rojo por un golpe */
function redSince(p: Player, clock: number): number {
  const at = reds.get(p) ?? -Infinity
  if (p.hurtAt <= at + RED_REST && at <= clock) return at
  reds.set(p, p.hurtAt)
  return p.hurtAt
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

/** Un punto rojo por enemigo, en una imagen chica que se arma a mano y se copia una vez (mil `fillRect` cargaban la placa) */
let dots: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; image: ImageData; pixels: Uint32Array } | null = null
function drawDots(ctx: CanvasRenderingContext2D, enemies: Game['enemies'], size: number, dpr: number, x0: number, y0: number, scale: number): void {
  const side = Math.round(size * dpr)
  if (side < 1) return
  if (!dots || dots.canvas.width !== side) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    const own = canvas.getContext('2d', { willReadFrequently: true })!
    const image = own.createImageData(side, side)
    dots = { canvas, ctx: own, image, pixels: new Uint32Array(image.data.buffer) }
  }
  const { pixels } = dots
  pixels.fill(0)
  const dot = Math.max(1, Math.round(2 * dpr))
  const color = safeColors ? 0xff1f8cff : 0xff3c34e0 // #ff8c1f o #e0343c (van al revés)
  for (let i = 0; i < enemies.length; i++) {
    const x = Math.round((x0 + enemies[i].x * scale - 1) * dpr)
    const y = Math.round((y0 + enemies[i].y * scale - 1) * dpr)
    if (x < 0 || y < 0 || x + dot > side || y + dot > side) continue
    for (let j = 0; j < dot; j++) for (let k = 0; k < dot; k++) pixels[(y + j) * side + x + k] = color
  }
  dots.ctx.putImageData(dots.image, 0, 0)
  ctx.drawImage(dots.canvas, 0, 0, size, size)
}

/** Las lagunas, los arbustos y las rejas en los minimapas */
function fillObstacles(ctx: CanvasRenderingContext2D, game: Game, scale: number, x: number, y: number, width: number, height: number): void {
  // Arbustos y rejas: una raya gruesa por cada uno
  const layout = LAYOUTS[game.map]
  if (layout) {
    ctx.strokeStyle = layout.ink
    ctx.lineCap = 'round'
    for (const group of groupsIn(game, x, y, width, height)) {
      for (const w of group.walls) {
        ctx.lineWidth = Math.max(1.5, w.r * 1.3 * scale)
        ctx.beginPath()
        ctx.moveTo(w.x1 * scale, w.y1 * scale)
        ctx.lineTo(w.x2 * scale, w.y2 * scale)
        ctx.stroke()
      }
      ctx.fillStyle = layout.ink
      for (const o of group.outlines) {
        ctx.beginPath()
        for (let i = 0; i < o.x.length; i++) ctx.lineTo(o.x[i] * scale, o.y[i] * scale)
        ctx.fill()
      }
    }
  }
  const ponds = pondsIn(game, x, y, width, height)
  if (!ponds.length) return
  ctx.fillStyle = 'rgba(70, 140, 135, 0.55)'
  ctx.beginPath()
  for (const p of ponds) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      const r = shoreOf(p, a)
      const [px, py] = [(p.x + Math.cos(a) * r) * scale, (p.y + Math.sin(a) * r) * scale]
      if (i) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
    }
    ctx.closePath()
  }
  ctx.fill()
}

/** Maestría en los minimapas: un rombo blanco y dorado */
function drawRelicDot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath()
  ctx.moveTo(x, y - size)
  ctx.lineTo(x + size * 0.75, y)
  ctx.lineTo(x, y + size)
  ctx.lineTo(x - size * 0.75, y)
  ctx.closePath()
  ctx.fillStyle = '#fff3c9'
  ctx.fill()
  ctx.strokeStyle = '#b5791f'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

/** `zoom`: cuánto se acerca (1: de fábrica) */
export function drawMinimap(ctx: CanvasRenderingContext2D, game: Game, size: number, dpr: number, square = false, zoom = 1): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, size, size)
  const r = size / 2
  const p = game.player
  const view = p.view
  const scale = (r * zoom) / (view.width * MINIMAP_REACH)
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
  ctx.save()
  ctx.translate(r - p.x * scale, r - p.y * scale)
  fillObstacles(ctx, game, scale, p.x - r / scale, p.y - r / scale, (r * 2) / scale, (r * 2) / scale)
  ctx.restore()
  // Maestría: solo la que entra en lo que muestra
  for (const relic of game.relics) if (Math.max(Math.abs(relic.x - p.x), Math.abs(relic.y - p.y)) * scale < r) drawRelicDot(ctx, r + (relic.x - p.x) * scale, r + (relic.y - p.y) * scale, 5)
  const enemies = game.enemies
  drawDots(ctx, enemies, size, dpr, r - p.x * scale, r - p.y * scale, scale)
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
  // Élites, en dorado
  ctx.fillStyle = `rgb(${ELITE_COLOR})`
  for (const e of game.enemies) {
    if (!e.elite) continue
    const dx = (e.x - p.x) * scale
    const dy = (e.y - p.y) * scale
    if (Math.hypot(dx, dy) <= r - 4) ctx.fillRect(r + dx - 2.5, r + dy - 2.5, 5, 5)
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
export function minimapToWorld(game: Game, size: number, mx: number, my: number, zoom = 1): { x: number; y: number } {
  const r = size / 2
  const p = game.player
  const scale = (r * zoom) / (p.view.width * MINIMAP_REACH)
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
  ctx.save()
  ctx.translate(ox, oy)
  fillObstacles(ctx, game, scale, 0, 0, game.worldWidth, game.worldHeight)
  ctx.restore()
  ctx.fillStyle = safeColors ? '#ff8c1f' : '#e0343c'
  const enemies = game.enemies
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(ox + enemies[i].x * scale - 1.5, oy + enemies[i].y * scale - 1.5, 3, 3)
  ctx.fillStyle = '#f2b84b'
  for (const e of enemies) if (isBoss(e.kind)) ctx.fillRect(ox + e.x * scale - 5, oy + e.y * scale - 5, 10, 10)
  for (const [image, list] of [[MINI_APPLE, game.apples], [MINI_MAGNET, game.magnets]] as const) {
    if (!image.complete || !image.naturalWidth) continue
    for (const item of list) ctx.drawImage(image, ox + item.x * scale - 7, oy + item.y * scale - 7, 14, 14)
  }
  for (const relic of game.relics) drawRelicDot(ctx, ox + relic.x * scale, oy + relic.y * scale, 7)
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
  // Nombres, para saber quién es cada punto (el propio también)
  ctx.font = nameFont(16)
  ctx.textAlign = 'center'
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
  for (const q of game.players) {
    ctx.fillStyle = q === game.player ? '#ffffff' : TEAMMATE_COLOR
    const x = Math.max(ox + 40, Math.min(ox + game.worldWidth * scale - 40, ox + q.x * scale))
    const y = oy + q.y * scale + (q.y * scale < 24 ? 20 : -10)
    ctx.strokeText(q.name, x, y)
    ctx.fillText(q.name, x, y)
  }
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
