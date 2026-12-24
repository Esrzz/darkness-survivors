// Mapas: cómo se ve el suelo de cada uno. Las imágenes viven en public/game/maps/<id>/. El suelo es un mosaico que se
// repite y encima van adornos sueltos repartidos al azar (siempre en el mismo lugar); solo los que tienen `solid` (piedras grandes, tumbas, estatuas, altares, troncos…) cierran el paso (los demás obstáculos están en obstacles.ts y ponds.ts).

import type { SongId } from '../lib/songs'
import type { Footing } from './outline'

export interface Decoration {
  /** Recorte dentro de la hoja de adornos: x, y, ancho, alto */
  source: readonly [number, number, number, number]
  /** Cuánto aparece comparado con los demás */
  weight: number
  /** Tamaño respecto del resto de los adornos del mapa (1 si no se pone) */
  size?: number
  /** Tiene fuego (`x`: dónde está a lo ancho, 0,5 si no se pone): a qué altura del dibujo (0 arriba, 1 abajo) y qué tan ancho es su resplandor en el mapa */
  light?: { y: number; size: number; x?: number }
  /** No se puede atravesar: dónde se apoya (ver outline.ts). A quien pasa por atrás lo tapa el dibujo */
  solid?: Footing
}

export interface MapLook {
  /** Color que se ve mientras cargan las imágenes */
  color: string
  ground: string
  /** Lado con el que se dibuja el mosaico del suelo, en píxeles de juego */
  tile: number
  atlas: string
  decorations: Decoration[]
  /** Tamaño de los adornos respecto de la hoja */
  scale: number
  /** El mapa se parte en celdas de este lado y cada una tiene como mucho un adorno… */
  cell: number
  /** …con esta probabilidad (0 a 1) */
  density: number
  /** Evitar que un adorno se repita en las celdas de al lado */
  noRepeat?: boolean
  /** Cuánto se apagan los adornos (0 a 1), para que no se confundan con los enemigos */
  dim?: number
  /** La mitad de los adornos se dibuja espejada (de izquierda a derecha) */
  mirror?: boolean
  /** Color (r, g, b) del resplandor de los adornos con luz; de fuego si no se pone */
  glow?: string
  /** Alfombras que cruzan el mapa a lo largo y a lo ancho (la hoja: tramo vertical, tramo acostado y cruce, de `side` px cada uno) */
  /** Lagunas por las que no se camina (ver ponds.ts) */
  ponds?: true
  carpet?: { src: string; side: number; width: number; everyX: number; everyY: number }
}

export const MAPS = {
  pradera: {
    color: '#566947',
    ground: '/game/maps/1/suelo.webp',
    tile: 640,
    atlas: '/game/maps/1/adornos.png',
    scale: 0.42,
    cell: 190,
    density: 0.6,
    decorations: [
      // Matas de pasto
      { source: [0, 0, 84, 95], weight: 6 },
      { source: [86, 0, 124, 99], weight: 5 },
      { source: [212, 0, 134, 111], weight: 4 },
      { source: [348, 0, 99, 79], weight: 6 },
      // Flores: blancas, amarillas y azules
      { source: [449, 0, 110, 107], weight: 3.5 },
      { source: [561, 0, 117, 103], weight: 3.5 },
      { source: [680, 0, 114, 101], weight: 3.5 },
      // Tréboles
      { source: [796, 0, 134, 90], weight: 2 },
      { source: [0, 113, 151, 99], weight: 2 },
      // Piedritas
      { source: [153, 113, 104, 59], weight: 1.2 },
      { source: [259, 113, 128, 68], weight: 1.2 },
      // Hongos, hojas, tierra y helecho
      { source: [389, 113, 84, 74], weight: 0.7 },
      { source: [475, 113, 83, 72], weight: 0.7 },
      { source: [560, 113, 146, 85], weight: 1 },
      { source: [708, 113, 173, 78], weight: 0.5 },
      { source: [0, 214, 164, 120], weight: 1.2 },
    ],
  },
  teodelina: {
    color: '#2a2d26',
    ground: '/game/maps/2/suelo.webp',
    tile: 640,
    atlas: '/game/maps/2/adornos.png',
    scale: 0.36,
    cell: 230,
    density: 0.4,
    noRepeat: true,
    mirror: true,
    decorations: [
      { source: [0, 0, 168, 172], weight: 3, solid: { back: [[28, 132], [45, 118], [120, 112], [148, 124]], front: [[28, 146], [50, 162], [100, 156], [148, 148]] } }, // Lápida
      { source: [170, 0, 147, 191], weight: 3, solid: { back: [[28, 160], [48, 142], [104, 142], [118, 158]], front: [[28, 170], [55, 182], [100, 176], [118, 168]] } }, // Cruz
      { source: [319, 0, 207, 156], weight: 1, solid: { back: [[24, 116], [60, 98], [130, 80], [170, 80], [188, 94]], front: [[24, 132], [98, 148], [150, 130], [188, 108]] } }, // Sarcófago
      { source: [528, 0, 199, 162], weight: 2, solid: { back: [[20, 104], [70, 80], [130, 66], [165, 72], [186, 100]], front: [[20, 128], [102, 155], [130, 138], [186, 116]] } }, // Lápida caída
      { source: [729, 0, 185, 128], weight: 2, size: 0.6 }, // Cráneo
      { source: [916, 0, 221, 143], weight: 1.2 }, // Esqueleto
      { source: [1139, 0, 212, 133], weight: 1.5 }, // Pila de huesos
      { source: [1353, 0, 163, 163], weight: 1 }, // Mano que sale de la tierra
      { source: [0, 193, 217, 122], weight: 0.5 }, // Caballero caído
      { source: [219, 193, 221, 99], weight: 0.6 }, // Cadáver
      { source: [442, 193, 203, 106], weight: 1 }, // Charco de sangre
      { source: [647, 193, 220, 113], weight: 0.8 }, // Sangre, huesos y daga
      { source: [869, 193, 191, 139], weight: 2 }, // Hongos
      { source: [1062, 193, 205, 134], weight: 2 }, // Espinas
      { source: [1269, 193, 228, 118], weight: 0.8 }, // Fosa abierta
      { source: [1499, 193, 171, 146], weight: 2 }, // Planta seca
    ],
  },
  castillo: {
    color: '#24272c',
    ground: '/game/maps/3/suelo.webp',
    tile: 640,
    atlas: '/game/maps/3/adornos.png',
    scale: 0.36,
    cell: 230,
    density: 0.4,
    noRepeat: true,
    mirror: true,
    carpet: { src: '/game/maps/3/alfombra.webp', side: 512, width: 190, everyX: 1500, everyY: 1250 },
    decorations: [
      { source: [0, 0, 107, 215], weight: 1.5, light: { y: 0.17, size: 170 } }, // Candelabro
      { source: [109, 0, 208, 167], weight: 1 }, // Armadura caída
      { source: [319, 0, 151, 220], weight: 0.6, solid: { back: [[12, 176], [50, 162], [120, 158], [144, 172]], front: [[12, 192], [36, 196], [78, 216], [100, 216], [144, 188]] } }, // Trono roto
      { source: [472, 0, 124, 230], weight: 1.2 }, // Estandarte rasgado
      { source: [598, 0, 208, 159], weight: 1.5, size: 0.85 }, // Pila de cráneos
      { source: [808, 0, 166, 157], weight: 1.2, size: 0.6 }, // Escudo
      { source: [976, 0, 171, 125], weight: 1, size: 0.45 }, // Copa volcada
      { source: [0, 232, 191, 183], weight: 0.8, size: 0.75 }, // Cofre roto
      { source: [193, 232, 182, 202], weight: 0.6, solid: { back: [[30, 160], [50, 145], [125, 145], [140, 160]], front: [[30, 180], [60, 194], [85, 200], [125, 194], [140, 182]] } }, // Gárgola
      { source: [377, 232, 163, 176], weight: 1.2, size: 0.8, light: { y: 0.3, size: 210 } }, // Brasero
      { source: [542, 232, 178, 171], weight: 1, size: 0.6 }, // Libros
      { source: [722, 232, 198, 144], weight: 1.2, size: 0.7 }, // Cadenas
      { source: [922, 232, 212, 168], weight: 2, size: 0.9 }, // Escombros
      { source: [1136, 232, 206, 166], weight: 0.8, solid: { back: [[4, 116], [60, 80], [150, 48], [202, 54]], front: [[4, 134], [52, 162], [170, 112], [202, 76]] } }, // Ataúd
    ],
  },
  bosque: {
    color: '#2b3a38',
    ground: '/game/maps/4/suelo.webp',
    tile: 640,
    atlas: '/game/maps/4/adornos.png',
    scale: 0.42,
    cell: 235,
    density: 0.4,
    noRepeat: true,
    mirror: true,
    dim: 0.42,
    glow: '70, 235, 170',
    decorations: [
      { source: [0, 0, 217, 226], weight: 3, size: 1.35 }, // Árbol muerto
      { source: [219, 0, 197, 218], weight: 2, size: 1.35 }, // Árbol que grita
      { source: [418, 0, 206, 202], weight: 1.2, size: 0.85 }, // Tocón con hacha
      { source: [626, 0, 228, 170], weight: 1.5, solid: { back: [[16, 126], [60, 108], [140, 82], [205, 62], [218, 72]], front: [[16, 150], [55, 162], [100, 148], [160, 122], [218, 96]] } }, // Tronco caído
      { source: [856, 0, 205, 200], weight: 1.5, size: 0.75 }, // Hongos que brillan
      { source: [1063, 0, 236, 204], weight: 2, size: 0.9 }, // Zarzas
      { source: [0, 228, 123, 227], weight: 1, light: { x: 0.28, y: 0.5, size: 200 } }, // Farol
      { source: [125, 228, 146, 230], weight: 1, solid: { back: [[36, 210], [58, 198], [82, 198], [106, 210]], front: [[36, 216], [68, 224], [106, 216]] } }, // Tótem de ciervo
      { source: [273, 228, 212, 211], weight: 0.7, solid: { back: [[12, 150], [60, 128], [150, 100], [190, 108], [200, 124]], front: [[12, 172], [80, 205], [140, 178], [200, 142]] } }, // Altar
      { source: [487, 228, 225, 219], weight: 1.2, size: 1.1 }, // Telaraña
      { source: [714, 228, 235, 194], weight: 1.5, size: 0.9 }, // Raíces
      { source: [951, 228, 207, 223], weight: 0.6 }, // Espantapájaros
      { source: [0, 460, 231, 193], weight: 2.5, size: 0.75 }, // Helechos
      { source: [233, 460, 229, 159], weight: 1.2, size: 0.8 }, // Huesos
      { source: [464, 460, 214, 217], weight: 0.6, size: 0.85 }, // Jaula
      { source: [680, 460, 214, 196], weight: 1, solid: { back: [[22, 140], [48, 104], [158, 104], [194, 138]], front: [[22, 158], [60, 170], [110, 176], [160, 178], [194, 164]] } }, // Piedra con runas
    ],
  },
  pantano: {
    color: '#3b3f34',
    ground: '/game/maps/5/suelo.webp',
    tile: 640,
    atlas: '/game/maps/5/adornos.webp',
    scale: 0.44,
    cell: 235,
    density: 0.42,
    noRepeat: true,
    mirror: true,
    dim: 0.34,
    glow: '90, 255, 200',
    ponds: true,
    decorations: [
      { source: [0, 0, 212, 219], weight: 2, size: 1.5 }, // Sauce muerto
      { source: [214, 0, 195, 216], weight: 3, size: 0.8 }, // Juncos
      { source: [411, 0, 177, 220], weight: 3, size: 0.8 }, // Totoras
      { source: [590, 0, 226, 168], weight: 2, solid: { back: [[16, 126], [60, 108], [140, 82], [205, 62], [218, 72]], front: [[16, 150], [55, 162], [100, 148], [160, 122], [218, 96]] } }, // Tronco caído
      { source: [818, 0, 127, 228], weight: 1, light: { x: 0.27, y: 0.42, size: 210 } }, // Farol verde
      { source: [947, 0, 153, 224], weight: 1 }, // Cruz con un trapo
      { source: [0, 230, 214, 192], weight: 1, size: 0.75 }, // Cráneo de vaca
      { source: [216, 230, 157, 216], weight: 0.8, size: 0.9 }, // Cartel
      { source: [375, 230, 228, 159], weight: 2, size: 0.85, solid: { back: [[18, 100], [52, 72], [162, 72], [202, 98]], front: [[18, 122], [70, 134], [95, 146], [140, 146], [160, 134], [202, 122]] } }, // Piedras con musgo
      { source: [605, 230, 216, 196], weight: 3, size: 0.75 }, // Pasto alto
      { source: [823, 230, 224, 202], weight: 0.6, size: 0.9, light: { y: 0.2, size: 170 }, solid: { back: [[22, 150], [55, 125], [165, 125], [204, 148]], front: [[22, 165], [60, 178], [120, 182], [170, 180], [204, 162]] } }, // Altar con velas
      { source: [1049, 230, 238, 190], weight: 1.5 }, // Raíces de mangle
    ],
  },
} satisfies Record<string, MapLook>

export type MapId = keyof typeof MAPS

/**
 * Reglas de cada mapa (aparte del dibujo): qué enemigos aparecen y qué jefes llegan. `difficulty.factor` multiplica la vida, el golpe y la cantidad de enemigos (apariciones y oleadas);
 * la velocidad no (con 1,5 los cuervos serían más rápidos que el jugador) ni la experiencia que da cada uno.
 */
/** «Fácil-media · ×1,50» */
export const difficultyText = (map: MapId): string => {
  const { label, factor } = MAP_RULES[map].difficulty
  return `${label} · ×${factor.toLocaleString('es-AR', { minimumFractionDigits: factor % 1 ? 2 : 0 })}`
}

/** Una escena del mapa (sacada de una partida), para elegirlo */
export const sceneOf = (map: MapId): string => `/game/maps/escena-${map}.webp`

/** De qué puede ser una oleada */
export type WaveKind = 'cuervo' | 'zombie' | 'ghost' | 'esqueleto'
export const WAVE_NAMES: Record<WaveKind, string> = { cuervo: 'Cuervos', zombie: 'Zombis', ghost: 'Fantasmas', esqueleto: 'Esqueletos' }

/** Los jefes, del más fácil al más difícil */
export type BossKind = 'sepulturero' | 'rey' | 'arbol' | 'llorona'
export const BOSS_ORDER: readonly BossKind[] = ['sepulturero', 'rey', 'arbol', 'llorona']

interface MapRules {
  enemies: readonly (WaveKind | 'cazador' | 'ahogado' | BossKind)[]
  /** Qué jefe llega en cada visita (a los 10, 20 y 30 minutos…); al terminar la lista, vuelve a empezar */
  bosses: readonly BossKind[]
  /** Cuánto sale cada enemigo comparado con los demás, sin contar cuervos ni esqueletos (si no se pone, zombis y fantasmas por igual) */
  mix?: Partial<Record<'zombie' | 'ghost' | 'cazador' | 'ahogado', number>>
  /** De qué es cada oleada, en orden (al terminar la lista, vuelve a empezar) */
  waves: readonly WaveKind[]
  difficulty: { label: string; factor: number }
  /** Su música (ver src/lib/songs.ts) */
  song: SongId
  /**
   * Mapa con mayoría de esqueletos: `others`, qué parte de los enemigos no son cuervos; `share`, cuántos de esos son
   * esqueletos (llega a eso en `ramp` segundos desde `start`). Sin esto, las reglas de siempre (ver `SKELETON`).
   */
  /** Por sus bordes deambula la Criatura, el comerciante (ver merchant.ts) */
  merchant?: boolean
  skeletons?: { others: number; share: number; start: number; ramp: number }
}

export const MAP_RULES: Record<MapId, MapRules> = {
  pradera: {
    enemies: ['cuervo', 'zombie', 'esqueleto', 'sepulturero'],
    bosses: ['sepulturero'],
    waves: ['cuervo', 'zombie', 'cuervo', 'esqueleto', 'zombie'],
    difficulty: { label: 'Fácil', factor: 1 },
    song: 'umbral-tranquilo',
  },
  teodelina: {
    enemies: ['cuervo', 'zombie', 'ghost', 'esqueleto', 'sepulturero'],
    bosses: ['sepulturero'],
    waves: ['cuervo', 'zombie', 'ghost', 'esqueleto', 'ghost'],
    difficulty: { label: 'Fácil-media', factor: 1.5 },
    song: 'graveyard-vigil',
  },
  castillo: {
    enemies: ['cuervo', 'zombie', 'ghost', 'esqueleto', 'sepulturero', 'rey'],
    bosses: ['sepulturero', 'sepulturero', 'rey'],
    waves: ['cuervo', 'esqueleto', 'ghost', 'zombie', 'esqueleto'],
    difficulty: { label: 'Media', factor: 2 },
    song: 'tomb-of-mist',
    merchant: true,
    skeletons: { others: 0.85, share: 0.75, start: 60, ramp: 240 },
  },
  bosque: {
    enemies: ['cuervo', 'zombie', 'ghost', 'esqueleto', 'cazador', 'sepulturero', 'rey', 'arbol'],
    bosses: ['sepulturero', 'rey', 'arbol'],
    mix: { ghost: 5, zombie: 3, cazador: 1.5 },
    waves: ['cuervo', 'ghost', 'zombie', 'ghost', 'esqueleto'],
    difficulty: { label: 'Media-difícil', factor: 2.5 },
    song: 'cursed-woods',
    merchant: true,
  },
  pantano: {
    enemies: ['cuervo', 'zombie', 'ghost', 'ahogado', 'esqueleto', 'sepulturero', 'rey', 'llorona'],
    bosses: ['sepulturero', 'rey', 'llorona'],
    mix: { ahogado: 5, ghost: 3, zombie: 2.5 },
    waves: ['cuervo', 'zombie', 'ghost', 'esqueleto', 'ghost'],
    difficulty: { label: 'Difícil', factor: 3 },
    song: 'cursed-woods',
    merchant: true,
  },
}
