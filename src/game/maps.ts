// Mapas: cómo se ve el suelo de cada uno. Las imágenes viven en public/game/maps/<id>/. El suelo es un mosaico que se
// repite y encima van adornos sueltos repartidos al azar (siempre en el mismo lugar); ninguno es un obstáculo.

export interface Decoration {
  /** Recorte dentro de la hoja de adornos: x, y, ancho, alto */
  source: readonly [number, number, number, number]
  /** Cuánto aparece comparado con los demás */
  weight: number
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
} satisfies Record<string, MapLook>

/**
 * Reglas de cada mapa (aparte del dibujo): qué enemigos aparecen y qué armas pueden salir de los signos de pregunta que
 * hay lejos en el mapa.
 */
export const MAP_RULES = {
  pradera: {
    enemies: ['cuervo', 'zombie'] as const,
    floorWeapons: ['kunai', 'sigilo'] as const,
  },
}
