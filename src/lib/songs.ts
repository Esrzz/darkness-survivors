export interface Song {
  name: string
  file: string
  /**
   * Segundo en el que vuelve al principio (si no está, al terminar el archivo). Ese punto cae justo en el compás, con el
   * final ya fundido sobre el comienzo; lo que sigue en el archivo es un resto igual al principio.
   */
  loop?: number
}

/**
 * Canciones del juego. Para sumar una: dejar el archivo en public/music/ y agregarla acá; aparece sola en Configuración →
 * Jugabilidad → Música del menú. La de cada mapa se elige en `MAP_RULES` (src/game/maps.ts).
 */
const list = {
  'main-menu': { name: 'Main menu DS song', file: '/music/menu.ogg' },
  'umbral-tranquilo': { name: 'Umbral Tranquilo (Deeper Peak)', file: '/music/pradera.ogg' },
  'graveyard-vigil': { name: 'Graveyard Vigil', file: '/music/teodelina.ogg', loop: 172.793 },
  'tomb-of-mist': { name: 'Tomb of Mist', file: '/music/castillo.ogg', loop: 153.508 },
  'cursed-woods': { name: 'Cursed Woods', file: '/music/bosque.ogg', loop: 128 },
} satisfies Record<string, Song>

export type SongId = keyof typeof list
export const SONGS: Record<SongId, Song> = list
export const SONG_IDS = Object.keys(list) as SongId[]
export const isSongId = (id: unknown): id is SongId => SONG_IDS.includes(id as SongId)
