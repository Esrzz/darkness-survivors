/**
 * Logros: se ganan jugando (no en partidas de prueba, con las teclas de desarrollo) y quedan guardados con la fecha en el
 * progreso de la cuenta (`progress.ts`). Cada uno mira una cifra: la mejor de una partida, una suma de todas las partidas
 * o si algo pasó alguna vez. Cada uno da monedas, que se cobran desde Colección.
 */
import { CHARACTERS } from '../game/sprite'
import { EVOLUTIONS, MASTERY_IDS, masteryTotal, MAX_WEAPONS, WEAPONS, type Mastery } from '../game/upgrades'
import { calmNow, type Player } from '../game/engine'
import type { WeaponId } from '../game/weapons'
import { addRun, readProgress, masteryTotals, saveProgress, unlockByAchievement, unlockColors, CHARACTER_ACHIEVEMENT, type AchievementStats, type CharacterStats, type Progress } from './progress'
import { COLORS } from './color'
import { readBest } from './ranking'
import { HISTORY_MAX, type RunRecord } from '../../shared/profile'
import { DEMO_MAP } from '../../shared/full'
import type { MissionDef } from '../../shared/missions'
import { addToMissions } from './missions'
import { defaultColorOf } from '../game/sprite'

export type AchievementGroup = 'supervivencia' | 'matanza' | 'armas' | 'evoluciones' | 'vida' | 'monedas' | 'colores' | 'grupo' | 'personajes' | 'criatura' | 'maestria'
type Metric = keyof AchievementStats

export interface Achievement {
  id: string
  group: AchievementGroup
  name: string
  description: string
  metric: Metric
  goal: number
  /** Para las cifras que son listas: el logro pide que esté este elemento (por ejemplo, una evolución) */
  item?: string
  /** Para las cifras de cada personaje (`timeByCharacter` y las demás): de cuál */
  character?: string
  /** Para `killsByKind`, `bossesByMap`, `timeByMap` y `damageByWeapon`: de qué enemigo, jefe en un mapa, mapa o arma */
  of?: string
}

export const ACHIEVEMENT_GROUPS: { id: AchievementGroup; label: string; icon: string }[] = [
  { id: 'supervivencia', label: 'Supervivencia', icon: '/game/icons/reloj.png' },
  { id: 'matanza', label: 'Matanza', icon: '/game/icons/guantelete.png' },
  { id: 'armas', label: 'Armas y nivel', icon: '/game/icons/tajo.png' },
  { id: 'personajes', label: 'Personajes', icon: '/game/icons/rayo.png' },
  { id: 'criatura', label: 'Criatura', icon: '/game/icons/criatura.png' },
  { id: 'maestria', label: 'Maestría', icon: '/game/icons/armadura.png' },
  { id: 'evoluciones', label: 'Evoluciones', icon: '/game/icons/eclipse.png' },
  { id: 'vida', label: 'Vida', icon: '/game/icons/colmillo.png' },
  { id: 'monedas', label: 'Monedas', icon: '/game/icons/moneda.png' },
  { id: 'colores', label: 'Colores', icon: '/game/icons/trebol.png' },
  { id: 'grupo', label: 'Multijugador', icon: '/game/icons/corazon.png' },
]

/** Hay más armas que casilleros: el logro pide llenarlos todos */
const WEAPON_COUNT = MAX_WEAPONS
/** Los que se desbloquean con un logro no cuentan para «todos los personajes» */
const COMMON = CHARACTERS.filter((c) => !(c.id in CHARACTER_ACHIEVEMENT))

/** Cuánta Maestría pide el logro de cada personaje, y cómo se llama */
const MASTERY_GOAL = 100
const MASTERY_NAMES: Record<string, string> = {
  kirian: 'Maestro de esgrima',
  luna: 'Puntería perfecta',
  miles: 'Nadie lo vio venir',
  aaron: 'Fe inquebrantable',
  olgrim: 'Barba de sabio',
  eldric: 'Doctor en tormentas',
  lilith: 'Infierno propio',
  charlotte: 'Cabeza dura',
  vorgath: 'Gran maestre',
  solanne: 'Mediodía eterno',
  selene: 'El lado oculto',
  gareth: 'Comandante supremo',
  cuervo: 'Leyenda del scrum',
  manatitood: 'Mono con documentos',
  criatura: 'Maestro del janeo',
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'sobrevivir-5', group: 'supervivencia', name: 'Superviviente', description: 'Sobreviví 5 minutos en una partida.', metric: 'bestTime', goal: 5 * 60 },
  { id: 'sobrevivir-10', group: 'supervivencia', name: 'Resistente', description: 'Sobreviví 10 minutos en una partida.', metric: 'bestTime', goal: 10 * 60 },
  { id: 'sobrevivir-20', group: 'supervivencia', name: 'Inquebrantable', description: 'Sobreviví 20 minutos en una partida.', metric: 'bestTime', goal: 20 * 60 },
  { id: 'sobrevivir-30', group: 'supervivencia', name: 'Señor de la oscuridad', description: 'Sobreviví 30 minutos en una partida.', metric: 'bestTime', goal: 30 * 60 },
  { id: 'sobrevivir-45', group: 'supervivencia', name: 'Inmortal', description: 'Sobreviví 45 minutos en una partida.', metric: 'bestTime', goal: 45 * 60 },
  { id: 'sobrevivir-60', group: 'supervivencia', name: 'Más allá del alba', description: 'Sobreviví 60 minutos en una partida.', metric: 'bestTime', goal: 60 * 60 },
  { id: 'castillo-10', group: 'supervivencia', name: 'Huésped indeseado', description: 'Sobreviví 10 minutos en el Salón del Castillo de Teodelina.', metric: 'timeByMap', goal: 10 * 60, of: 'castillo' },
  { id: 'castillo-30', group: 'supervivencia', name: 'Dueño del castillo', description: 'Sobreviví 30 minutos en el Salón del Castillo de Teodelina.', metric: 'timeByMap', goal: 30 * 60, of: 'castillo' },
  { id: 'bosque-10', group: 'supervivencia', name: 'Perdido en el bosque', description: 'Sobreviví 10 minutos en el Bosque maldito.', metric: 'timeByMap', goal: 10 * 60, of: 'bosque' },
  { id: 'bosque-30', group: 'supervivencia', name: 'Raíces profundas', description: 'Sobreviví 30 minutos en el Bosque maldito.', metric: 'timeByMap', goal: 30 * 60, of: 'bosque' },
  { id: 'bosque-45', group: 'supervivencia', name: 'Guardián del bosque', description: 'Sobreviví 45 minutos en el Bosque maldito.', metric: 'timeByMap', goal: 45 * 60, of: 'bosque' },
  { id: 'pantano-10', group: 'supervivencia', name: 'Hasta las rodillas', description: 'Sobreviví 10 minutos en el Pantano de las Ánimas.', metric: 'timeByMap', goal: 10 * 60, of: 'pantano' },
  { id: 'pantano-30', group: 'supervivencia', name: 'Aguas negras', description: 'Sobreviví 30 minutos en el Pantano de las Ánimas.', metric: 'timeByMap', goal: 30 * 60, of: 'pantano' },
  { id: 'pantano-45', group: 'supervivencia', name: 'Alma en pena', description: 'Sobreviví 45 minutos en el Pantano de las Ánimas.', metric: 'timeByMap', goal: 45 * 60, of: 'pantano' },
  { id: 'matar-1000', group: 'matanza', name: 'Cazador', description: 'Eliminá 1.000 enemigos en total.', metric: 'killsTotal', goal: 1000 },
  { id: 'matar-10000', group: 'matanza', name: 'Verdugo', description: 'Eliminá 10.000 enemigos en total.', metric: 'killsTotal', goal: 10000 },
  { id: 'matar-100000', group: 'matanza', name: 'Azote de la noche', description: 'Eliminá 100.000 enemigos en total.', metric: 'killsTotal', goal: 100000 },
  { id: 'sepulturero', group: 'matanza', name: 'Bajo tierra', description: 'Derrotá al Sepulturero.', metric: 'killsByKind', goal: 1, of: 'sepulturero' },
  { id: 'sepulturero-teodelina', group: 'matanza', name: 'Cavó su propia tumba', description: 'Derrotá al Sepulturero en Teodelina fúnebre.', metric: 'bossesByMap', goal: 1, of: 'teodelina:sepulturero' },
  { id: 'sepulturero-10', group: 'matanza', name: 'Exhumador', description: 'Derrotá 10 veces al Sepulturero.', metric: 'killsByKind', goal: 10, of: 'sepulturero' },
  { id: 'rey-esqueleto', group: 'matanza', name: 'Jaque mate', description: 'Derrotá al Rey esqueleto.', metric: 'killsByKind', goal: 1, of: 'rey' },
  { id: 'arbol-maldito', group: 'matanza', name: 'Leña del árbol caído', description: 'Derrotá al Árbol maldito.', metric: 'killsByKind', goal: 1, of: 'arbol' },
  { id: 'arbol-10', group: 'matanza', name: 'Leñador', description: 'Derrotá 10 veces al Árbol maldito.', metric: 'killsByKind', goal: 10, of: 'arbol' },
  { id: 'cazador-1', group: 'matanza', name: 'Primera presa', description: 'Eliminá un cazador maldito.', metric: 'killsByKind', goal: 1, of: 'cazador' },
  { id: 'cazadores-500', group: 'matanza', name: 'Cazador cazado', description: 'Eliminá 500 cazadores malditos en total.', metric: 'killsByKind', goal: 500, of: 'cazador' },
  { id: 'cazadores-2500', group: 'matanza', name: 'Temporada de caza', description: 'Eliminá 2.500 cazadores malditos en total.', metric: 'killsByKind', goal: 2500, of: 'cazador' },
  { id: 'ahogado-1', group: 'matanza', name: 'Guardavidas', description: 'Eliminá un ahogado.', metric: 'killsByKind', goal: 1, of: 'ahogado' },
  { id: 'ahogados-1000', group: 'matanza', name: 'Agua que no has de beber', description: 'Eliminá 1.000 ahogados en total.', metric: 'killsByKind', goal: 1000, of: 'ahogado' },
  { id: 'ahogados-5000', group: 'matanza', name: 'Bajó la marea', description: 'Eliminá 5.000 ahogados en total.', metric: 'killsByKind', goal: 5000, of: 'ahogado' },
  { id: 'llorona', group: 'matanza', name: 'Último llanto', description: 'Derrotá a La Llorona.', metric: 'killsByKind', goal: 1, of: 'llorona' },
  { id: 'llorona-10', group: 'matanza', name: 'Pañuelo de lágrimas', description: 'Derrotá 10 veces a La Llorona.', metric: 'killsByKind', goal: 10, of: 'llorona' },
  { id: 'esqueletos-5000', group: 'matanza', name: 'Rompehuesos', description: 'Eliminá 5.000 esqueletos en total.', metric: 'killsByKind', goal: 5000, of: 'esqueleto' },
  { id: 'masacre', group: 'matanza', name: 'Masacre', description: 'Eliminá 1.000 enemigos en una sola partida.', metric: 'bestKills', goal: 1000 },
  { id: 'danio-millon', group: 'matanza', name: 'Devastador', description: 'Hacé 1.000.000 de daño en una partida.', metric: 'bestDamage', goal: 1000000 },
  { id: 'nivel-25', group: 'armas', name: 'Veterano', description: 'Llegá a nivel 25 en una partida.', metric: 'bestLevel', goal: 25 },
  { id: 'nivel-50', group: 'armas', name: 'Leyenda', description: 'Llegá a nivel 50 en una partida.', metric: 'bestLevel', goal: 50 },
  { id: 'arma-maxima', group: 'armas', name: 'Maestro de armas', description: 'Llevá un arma a su nivel máximo.', metric: 'weaponMax', goal: 1 },
  { id: 'arsenal', group: 'armas', name: 'Arsenal completo', description: `Tené ${WEAPON_COUNT} armas a la vez.`, metric: 'bestWeapons', goal: WEAPON_COUNT },
  { id: 'personajes', group: 'armas', name: 'Polifacético', description: 'Jugá una partida con cada personaje.', metric: 'characters', goal: COMMON.length },
  { id: 'eldric-10', group: 'personajes', name: 'Aprendiz de la tormenta', description: 'Sobreviví 10 minutos con Eldric.', metric: 'timeByCharacter', goal: 10 * 60, character: 'eldric' },
  { id: 'eldric-nivel-50', group: 'personajes', name: 'Archimago', description: 'Llegá a nivel 50 con Eldric.', metric: 'levelByCharacter', goal: 50, character: 'eldric' },
  { id: 'eldric-tormenta', group: 'personajes', name: 'Señor del trueno', description: 'Conseguí la Tormenta magnética con Eldric.', metric: 'evolutionsByCharacter', goal: 1, item: 'tormenta', character: 'eldric' },
  { id: 'lilith-10', group: 'personajes', name: 'Alma en llamas', description: 'Sobreviví 10 minutos con Lilith.', metric: 'timeByCharacter', goal: 10 * 60, character: 'lilith' },
  { id: 'lilith-nivel-50', group: 'personajes', name: 'Reina del infierno', description: 'Llegá a nivel 50 con Lilith.', metric: 'levelByCharacter', goal: 50, character: 'lilith' },
  { id: 'charlotte-10', group: 'personajes', name: 'Susurro de huesos', description: 'Sobreviví 10 minutos con Charlotte.', metric: 'timeByCharacter', goal: 10 * 60, character: 'charlotte' },
  { id: 'charlotte-nivel-50', group: 'personajes', name: 'Reina de los cráneos', description: 'Llegá a nivel 50 con Charlotte.', metric: 'levelByCharacter', goal: 50, character: 'charlotte' },
  { id: 'gareth-10', group: 'personajes', name: 'Guardia de turno', description: 'Sobreviví 10 minutos con Gareth.', metric: 'timeByCharacter', goal: 10 * 60, character: 'gareth' },
  { id: 'gareth-nivel-50', group: 'personajes', name: 'Capitán de la guardia', description: 'Llegá a nivel 50 con Gareth.', metric: 'levelByCharacter', goal: 50, character: 'gareth' },
  { id: 'vorgath-10', group: 'personajes', name: 'Primer ritual', description: 'Sobreviví 10 minutos con Vorgath.', metric: 'timeByCharacter', goal: 10 * 60, character: 'vorgath' },
  { id: 'vorgath-nivel-50', group: 'personajes', name: 'Señor del aquelarre', description: 'Llegá a nivel 50 con Vorgath.', metric: 'levelByCharacter', goal: 50, character: 'vorgath' },
  { id: 'solanne-10', group: 'personajes', name: 'Primera luz', description: 'Sobreviví 10 minutos con Solanne.', metric: 'timeByCharacter', goal: 10 * 60, character: 'solanne' },
  { id: 'solanne-nivel-50', group: 'personajes', name: 'Sol invicto', description: 'Llegá a nivel 50 con Solanne.', metric: 'levelByCharacter', goal: 50, character: 'solanne' },
  { id: 'selene-10', group: 'personajes', name: 'Cuarto creciente', description: 'Sobreviví 10 minutos con Selene.', metric: 'timeByCharacter', goal: 10 * 60, character: 'selene' },
  { id: 'selene-nivel-50', group: 'personajes', name: 'La cara oculta', description: 'Llegá a nivel 50 con Selene.', metric: 'levelByCharacter', goal: 50, character: 'selene' },
  { id: 'cuervo-10', group: 'personajes', name: 'Primer tackle', description: 'Sobreviví 10 minutos con Cuervo.', metric: 'timeByCharacter', goal: 10 * 60, character: 'cuervo' },
  { id: 'cuervo-nivel-50', group: 'personajes', name: 'Capitán del seleccionado', description: 'Llegá a nivel 50 con Cuervo.', metric: 'levelByCharacter', goal: 50, character: 'cuervo' },
  { id: 'cuervo-critico', group: 'personajes', name: 'Try de penal', description: 'Hacé 1.000.000 de daño crítico en total con Cuervo.', metric: 'critByCharacter', goal: 1000000, character: 'cuervo' },
  { id: 'manatitood-10', group: 'personajes', name: 'Primera ronda', description: 'Sobreviví 10 minutos con Manatitood.', metric: 'timeByCharacter', goal: 10 * 60, character: 'manatitood' },
  { id: 'manatitood-nivel-50', group: 'personajes', name: 'Eslabón perdido', description: 'Llegá a nivel 50 con Manatitood.', metric: 'levelByCharacter', goal: 50, character: 'manatitood' },
  { id: 'manatitood-30', group: 'personajes', name: 'La última y nos vamos', description: 'Sobreviví 30 minutos con Manatitood.', metric: 'timeByCharacter', goal: 30 * 60, character: 'manatitood' },
  { id: 'platano-danio', group: 'armas', name: 'República bananera', description: 'Hacé 100.000 de daño con el Plátano en una partida.', metric: 'damageByWeapon', goal: 100000, of: 'platano' },
  { id: 'guinda-danio', group: 'armas', name: 'Tercer tiempo', description: 'Hacé 100.000 de daño con la Guinda en una partida.', metric: 'damageByWeapon', goal: 100000, of: 'guinda' },
  { id: 'criatura-ver', group: 'criatura', name: 'Otro padre ausente', description: 'Encontrá a la Criatura.', metric: 'merchantMet', goal: 1 },
  { id: 'criatura-1', group: 'criatura', name: 'Cliente nuevo', description: 'Comprale algo a la Criatura.', metric: 'merchantBought', goal: 1 },
  { id: 'criatura-50', group: 'criatura', name: 'Cliente frecuente', description: 'Comprá 50 pasivas o niveles a Criatura.', metric: 'merchantBought', goal: 50 },
  { id: 'criatura-250', group: 'criatura', name: 'Terror de los palmereros', description: 'Comprá 250 pasivas o niveles a Criatura.', metric: 'merchantBought', goal: 250 },
  { id: 'criatura-1000', group: 'criatura', name: 'Socio de la Criatura', description: 'Compra 1.000 pasivas o niveles a Criatura.', metric: 'merchantBought', goal: 1000 },
  { id: 'novena', group: 'criatura', name: 'La novena', description: 'Tené 9 pasivas a la vez.', metric: 'bestPassives', goal: 9 },
  { id: 'criatura-gasto', group: 'criatura', name: 'Hasta la última moneda', description: 'Gastá 600 monedas en una sola visita.', metric: 'bestVisit', goal: 600 },
  { id: 'criatura-10', group: 'criatura', name: 'El negocio es mío', description: 'Sobreviví 10 minutos con Criatura.', metric: 'timeByCharacter', goal: 10 * 60, character: 'criatura' },
  { id: 'criatura-nivel-50', group: 'criatura', name: 'Monopolio', description: 'Llegá a nivel 50 con Criatura.', metric: 'levelByCharacter', goal: 50, character: 'criatura' },
  { id: 'camino-danio', group: 'armas', name: 'Tierra quemada', description: 'Hacé 100.000 de daño con Camino infernal en una partida.', metric: 'damageByWeapon', goal: 100000, of: 'camino' },
  { id: 'evo-luna', group: 'evoluciones', name: 'Luna llena', description: 'Conseguí la Profecía sangrienta.', metric: 'evolutions', goal: 1, item: 'luna' },
  { id: 'evo-eclipse', group: 'evoluciones', name: 'Eclipse total', description: 'Conseguí el Eclipse.', metric: 'evolutions', goal: 1, item: 'eclipse' },
  { id: 'evo-compuesto', group: 'evoluciones', name: 'Ojo certero', description: 'Conseguí el Arco compuesto.', metric: 'evolutions', goal: 1, item: 'compuesto' },
  { id: 'evo-gemelos', group: 'evoluciones', name: 'Sombras gemelas', description: 'Conseguí los Kunais gemelos.', metric: 'evolutions', goal: 1, item: 'gemelos' },
  { id: 'evo-vampirica', group: 'evoluciones', name: 'Sed de sangre', description: 'Conseguí la Espada vampírica.', metric: 'evolutions', goal: 1, item: 'vampirica' },
  { id: 'evo-tormenta', group: 'evoluciones', name: 'Ojo de la tormenta', description: 'Conseguí la Tormenta magnética.', metric: 'evolutions', goal: 1, item: 'tormenta' },
  { id: 'evo-verdugo', group: 'evoluciones', name: 'Cabeza rodante', description: 'Conseguí el Hacha del verdugo.', metric: 'evolutions', goal: 1, item: 'verdugo' },
  { id: 'evo-rey', group: 'evoluciones', name: 'Larga vida al rey', description: 'Conseguí la Alabarda del rey.', metric: 'evolutions', goal: 1, item: 'rey' },
  { id: 'evo-coro', group: 'evoluciones', name: 'Canto de huesos', description: 'Conseguí el Coro de calaveras.', metric: 'evolutions', goal: 1, item: 'coro' },
  { id: 'evo-juramento', group: 'evoluciones', name: 'Hasta que la muerte nos separe', description: 'Conseguí el Juramento eterno.', metric: 'evolutions', goal: 1, item: 'juramento' },
  { id: 'evo-averno', group: 'evoluciones', name: 'Pies de fuego', description: 'Conseguí la Senda del averno.', metric: 'evolutions', goal: 1, item: 'averno' },
  { id: 'evo-todas', group: 'evoluciones', name: 'Alquimista', description: 'Conseguí todas las evoluciones.', metric: 'evolutions', goal: Object.keys(EVOLUTIONS).length },
  { id: 'evo-dos', group: 'evoluciones', name: 'Doble evolución', description: 'Tené 2 evoluciones a la vez.', metric: 'bestEvolutions', goal: 2 },
  { id: 'robo-partida', group: 'vida', name: 'Sanguijuela', description: 'Robá 1.000 de vida en una partida.', metric: 'bestStolen', goal: 1000 },
  { id: 'robo-total', group: 'vida', name: 'Vampiro', description: 'Robá 25.000 de vida en total.', metric: 'stolenTotal', goal: 25000 },
  { id: 'curar-partida', group: 'vida', name: 'Incansable', description: 'Curate 2.000 de vida en una partida.', metric: 'bestHealed', goal: 2000 },
  { id: 'intocable', group: 'vida', name: 'Intocable', description: 'Sobreviví 10 minutos sin recibir daño.', metric: 'bestCalm', goal: 10 * 60 },
  { id: 'monedas-partida', group: 'monedas', name: 'Bolsillos llenos', description: 'Juntá 300 monedas en una partida.', metric: 'bestCoins', goal: 300 },
  { id: 'monedas-total', group: 'monedas', name: 'Tesorero', description: 'Juntá 5.000 monedas en total.', metric: 'coinsTotal', goal: 5000 },
  { id: 'color-1', group: 'colores', name: 'Un toque de color', description: 'Desbloqueá un color cumpliendo su tarea.', metric: 'colorsUnlocked', goal: 1 },
  { id: 'color-10', group: 'colores', name: 'Paleta', description: 'Desbloqueá 10 colores.', metric: 'colorsUnlocked', goal: 10 },
  { id: 'color-personaje', group: 'colores', name: 'Vestuario completo', description: 'Desbloqueá todos los colores de un personaje.', metric: 'bestCharacterColors', goal: COLORS.length - 1 },
  { id: 'color-todos', group: 'colores', name: 'Arcoíris', description: 'Desbloqueá todos los colores de todos los personajes.', metric: 'colorsUnlocked', goal: (COLORS.length - 1) * COMMON.length },
  { id: 'grupo', group: 'grupo', name: 'Compañía', description: 'Jugá una partida en grupo.', metric: 'groupGames', goal: 1 },
  { id: 'revivir', group: 'grupo', name: 'Ángel guardián', description: 'Reviví a un compañero.', metric: 'revives', goal: 1 },
  { id: 'grupo-15', group: 'grupo', name: 'Hermandad', description: 'Sobreviví 15 minutos en grupo.', metric: 'bestGroupTime', goal: 15 * 60 },
  ...CHARACTERS.map((c): Achievement => ({ id: `maestria-${c.id}`, group: 'maestria', name: MASTERY_NAMES[c.id] ?? `Maestría de ${c.name}`, description: `Juntá ${MASTERY_GOAL} de Maestría con ${c.name}.`, metric: 'masteryByCharacter', goal: MASTERY_GOAL, character: c.id })),
]

/** Lo que lleva la partida en curso (para sumarlo a lo guardado) */
export interface RunStats {
  time: number
  kills: number
  level: number
  weapons: { id: WeaponId; level: number }[]
  character: string
  group: boolean
  revives: number
  evolutions: string[]
  stolen: number
  healed: number
  calm: number
  coins: number
  damage: number
  map: string
  killsByKind: Record<string, number>
  /** Jefes derrotados, con el mapa (las partidas anotadas por una versión vieja no la traen) */
  bossesByMap?: Record<string, number>
  /** Lo que tardó en vencer a cada jefe, con la misma clave (las partidas de una versión vieja no lo traen) */
  bossTimes?: Record<string, number>
  weaponDamage: Record<string, number>
  met: boolean
  bought: number
  bestVisit: number
  passives: number
  /** Maestría que juntó (las partidas anotadas por una versión vieja no la traen) */
  relics?: Mastery
  /** Salió antes de morir: no cuenta como mejor partida */
  quit: boolean
  /** Fue un desafío del día: tiene sus propias reglas, no se compara con las demás */
  daily?: boolean
  /** Lo que la partida suma a las tareas de los colores del personaje */
  characterRun: CharacterStats
}

export const runOf = (me: Player, time: number, group: boolean, map: string, quit = false): RunStats => ({
  map,
  quit,
  killsByKind: { ...me.killsByKind, ...me.bosses },
  bossesByMap: Object.fromEntries(Object.entries(me.bosses).map(([kind, n]) => [`${map}:${kind}`, n])),
  bossTimes: Object.fromEntries(Object.entries(me.bossTimes ?? {}).map(([kind, n]) => [`${map}:${kind}`, n])),
  weaponDamage: { ...me.weaponDamage },
  met: me.met,
  bought: me.bought,
  bestVisit: me.bestVisit,
  passives: me.passives.length,
  relics: { ...me.relics },
  time,
  kills: me.kills,
  level: me.level,
  weapons: me.weapons.map((w) => ({ id: w.id, level: w.level })),
  character: me.character,
  group,
  revives: me.revives,
  evolutions: me.weapons.filter((w) => EVOLUTIONS[w.id]).map((w) => w.id),
  stolen: me.stolen ?? 0,
  healed: me.healed,
  calm: calmNow(me, time),
  coins: me.coins ?? 0,
  damage: me.damageDone,
  characterRun: {
    kills: me.kills,
    levels: me.level - 1,
    healed: me.healed,
    crit: me.critDamage,
    time,
    apples: me.apples,
    chests: me.chests,
    ghosts: me.killsByKind.ghost ?? 0,
  },
})

/** Junta dos listas de cifras por nombre */
const combine = (a: Record<string, number>, b: Record<string, number>, how: (x: number, y: number) => number): Record<string, number> => {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = how(out[k] ?? 0, v)
  return out
}

/** Lo guardado más la partida en curso */
function merge(stats: AchievementStats, run: RunStats | null): AchievementStats {
  if (!run) return stats
  return {
    // (la pone `checkAchievements`, con la de esta partida)
    masteryByCharacter: stats.masteryByCharacter,
    bestTime: Math.max(stats.bestTime, run.time),
    killsTotal: stats.killsTotal + run.kills,
    bestKills: Math.max(stats.bestKills, run.kills),
    bestLevel: Math.max(stats.bestLevel, run.level),
    weaponMax: Math.max(stats.weaponMax, run.weapons.some((w) => w.level >= WEAPONS[w.id].maxLevel) ? 1 : 0),
    bestWeapons: Math.max(stats.bestWeapons, run.weapons.length),
    characters: stats.characters.includes(run.character) || run.character in CHARACTER_ACHIEVEMENT ? stats.characters : [...stats.characters, run.character],
    groupGames: stats.groupGames + (run.group ? 1 : 0),
    revives: stats.revives + run.revives,
    bestGroupTime: run.group ? Math.max(stats.bestGroupTime, run.time) : stats.bestGroupTime,
    colorsUnlocked: stats.colorsUnlocked,
    bestCharacterColors: stats.bestCharacterColors,
    evolutions: [...new Set([...stats.evolutions, ...run.evolutions])],
    bestEvolutions: Math.max(stats.bestEvolutions, run.evolutions.length),
    bestStolen: Math.max(stats.bestStolen, run.stolen),
    stolenTotal: stats.stolenTotal + run.stolen,
    bestHealed: Math.max(stats.bestHealed, run.healed),
    bestCalm: Math.max(stats.bestCalm, run.calm),
    bestCoins: Math.max(stats.bestCoins, run.coins),
    coinsTotal: stats.coinsTotal + run.coins,
    bestDamage: Math.max(stats.bestDamage, run.damage),
    timeByCharacter: { ...stats.timeByCharacter, [run.character]: Math.max(stats.timeByCharacter[run.character] ?? 0, run.time) },
    levelByCharacter: { ...stats.levelByCharacter, [run.character]: Math.max(stats.levelByCharacter[run.character] ?? 0, run.level) },
    critByCharacter: combine(stats.critByCharacter, { [run.character]: run.characterRun.crit }, (x, y) => x + y),
    killsByKind: combine(stats.killsByKind, run.killsByKind, (x, y) => x + y),
    merchantMet: Math.max(stats.merchantMet, run.met ? 1 : 0),
    merchantBought: stats.merchantBought + run.bought,
    bestVisit: Math.max(stats.bestVisit, run.bestVisit),
    bestPassives: Math.max(stats.bestPassives, run.passives),
    bossesByMap: combine(stats.bossesByMap, run.bossesByMap ?? {}, (x, y) => x + y),
    bossTimes: combine(stats.bossTimes, Object.fromEntries(Object.entries(run.bossTimes ?? {}).map(([k, v]) => [k, stats.bossTimes[k] ? Math.min(stats.bossTimes[k], v) : v])), (_, y) => y),
    timeByMap: combine(stats.timeByMap, { [run.map]: run.time }, Math.max),
    damageByWeapon: combine(stats.damageByWeapon, run.weaponDamage, Math.max),
    runs: stats.runs + 1,
    damageTotal: stats.damageTotal + run.damage,
    weaponDamageTotal: combine(stats.weaponDamageTotal, run.weaponDamage, (x, y) => x + y),
    evolutionsByCharacter: { ...stats.evolutionsByCharacter, [run.character]: [...new Set([...(stats.evolutionsByCharacter[run.character] ?? []), ...run.evolutions])] },
  }
}

/** Cifra que mira un logro (para la barra de progreso) */
export const metricValue = (stats: AchievementStats, achievement: Pick<Achievement, 'metric' | 'item' | 'character' | 'of'>): number => {
  const all = stats[achievement.metric]
  const v = typeof all === 'object' && !Array.isArray(all) ? (all[achievement.character ?? achievement.of ?? ''] ?? 0) : all
  if (Array.isArray(v)) return achievement.item ? (v.includes(achievement.item) ? 1 : 0) : v.length
  return v
}

/** Anota la partida en el historial y, si es la más larga de ese mapa y modo, para compararse después */
function remember(accountId: string, progress: Progress, run: RunStats, at: number): void {
  const mode = run.group ? 'grupo' : 'solo'
  const { map, character, level, kills } = run
  const record: RunRecord = { at, map, mode, character, level, kills, time: Math.round(run.time), damage: Math.round(run.damage), coins: Math.round(run.coins), ...(run.quit ? { quit: true } : {}) }
  progress.history = [record, ...progress.history].slice(0, HISTORY_MAX)
  const key = `${map}:${mode}`
  if (!run.quit && !run.daily && run.time >= (readBest(accountId, map, mode) ?? 0)) progress.bestRuns[key] = record
}

/** Monedas que da un logro según lo que cuesta: los que no están acá dan BASE_REWARD */
const BASE_REWARD = 50
const REWARDS: Record<number, string[]> = {
  100: ['sobrevivir-20', 'castillo-10', 'matar-10000', 'sepulturero-10', 'esqueletos-5000', 'masacre', 'nivel-50', 'arsenal', 'evo-dos', 'robo-partida', 'curar-partida', 'monedas-partida', 'color-10', 'grupo-15', 'criatura-50', 'novena', 'cazadores-500', 'ahogados-1000'],
  150: ['sobrevivir-30', 'bosque-10', 'pantano-10', 'rey-esqueleto', 'danio-millon', 'personajes', 'guinda-danio', 'platano-danio', 'camino-danio', 'criatura-gasto', 'monedas-total', 'robo-total'],
  250: ['sobrevivir-45', 'bosque-30', 'pantano-30', 'arbol-maldito', 'llorona', 'castillo-30', 'criatura-250', 'cuervo-critico', 'manatitood-30', 'color-personaje', 'intocable', 'cazadores-2500', 'ahogados-5000'],
  500: ['sobrevivir-60', 'bosque-45', 'pantano-45', 'arbol-10', 'llorona-10', 'matar-100000', 'evo-todas', 'criatura-1000', 'color-todos'],
}
const REWARD_OF = new Map(Object.entries(REWARDS).flatMap(([coins, ids]) => ids.map((id) => [id, Number(coins)] as const)))
export function rewardOf(a: Achievement): number {
  // Los de cada personaje: 10 minutos es lo de siempre; nivel 50, bastante más
  return REWARD_OF.get(a.id) ?? (a.metric === 'levelByCharacter' || a.metric === 'masteryByCharacter' ? 150 : a.metric === 'evolutions' || a.metric === 'evolutionsByCharacter' ? 100 : BASE_REWARD)
}
export const rewardSum = (list: Achievement[]): number => list.reduce((sum, a) => sum + rewardOf(a), 0)

/** Los que no se pueden ganar en la demo (un mapa, un personaje y sin jugar en red). El color negro pide fantasmas, que ahí no hay */
const FULL_ONLY = ['personajes', 'sepulturero-teodelina', 'rey-esqueleto', 'arbol-maldito', 'arbol-10', 'cazador-1', 'cazadores-500', 'cazadores-2500', 'ahogado-1', 'ahogados-1000', 'ahogados-5000', 'llorona', 'llorona-10', 'novena', 'color-10', 'color-personaje', 'color-todos']
export const inDemo = (a: Achievement): boolean =>
  !(FULL_ONLY.includes(a.id) || a.group === 'grupo' || a.group === 'criatura' || (a.metric === 'timeByMap' && a.of !== DEMO_MAP) || (a.character && a.character !== CHARACTERS[0].id))

/** Logros ganados con el premio sin cobrar */
export const unclaimed = (progress: Progress): Achievement[] => ACHIEVEMENTS.filter((a) => progress.achievements[a.id] && !progress.claimed.includes(a.id))

/** Cobra el premio de esos logros (los que estén ganados y sin cobrar); devuelve las monedas */
export function claimAchievements(accountId: string, ids: string[]): number {
  const progress = readProgress(accountId)
  const list = unclaimed(progress).filter((a) => ids.includes(a.id))
  if (!list.length) return 0
  progress.claimed.push(...list.map((a) => a.id))
  progress.coins += rewardSum(list)
  saveProgress(accountId, progress)
  return rewardSum(list)
}

/** Ícono de un logro: el arma que pide, o el de su grupo */
export const achievementIcon = (a: Achievement): string | undefined => (a.item && a.item in WEAPONS ? WEAPONS[a.item as WeaponId].icon : ACHIEVEMENT_GROUPS.find((g) => g.id === a.group)?.icon)

/** Las cifras que son segundos */
export const isTimeMetric = (a: Achievement): boolean => ['bestTime', 'bestGroupTime', 'bestCalm', 'timeByCharacter', 'timeByMap'].includes(a.metric)

/** Los empezados y sin ganar, del más cercano al más lejano (`demo`: solo los que se pueden ganar ahí) */
export function nearest(progress: Progress, demo = false): Achievement[] {
  const share = (a: Achievement) => metricValue(progress.stats, a) / a.goal
  // (lo ya cumplido figura como ganado recién al terminar otra partida: hasta entonces no se muestra)
  return ACHIEVEMENTS.filter((a) => !progress.achievements[a.id] && share(a) > 0 && share(a) < 1 && (!demo || inDemo(a))).sort((a, b) => share(b) - share(a))
}

/**
 * Revisa los logros y las tareas de los colores con lo guardado más la partida en curso: desbloquea lo que se cumple y
 * lo devuelve. Con `commit` (al terminar la partida) la partida se suma a lo guardado; si no (durante la partida), solo se
 * miran.
 */
export function checkAchievements(accountId: string, run: RunStats | null, commit: boolean): { achievements: Achievement[]; colors: string[]; missions: MissionDef[] } {
  const progress = readProgress(accountId)
  const stats = merge(progress.stats, run)
  // Colores: las tareas del personaje de la partida
  let colors: string[] = []
  if (run) {
    const characterStats = addRun(progress.characterStats[run.character], run.characterRun)
    colors = unlockColors(progress, run.character, characterStats)
    if (commit) progress.characterStats[run.character] = characterStats
  }
  const extraOf = (c: { id: string }) => (progress.colors[c.id] ?? []).filter((id) => id !== defaultColorOf(c.id)).length
  const extra = CHARACTERS.map(extraOf)
  stats.colorsUnlocked = COMMON.reduce((sum, c) => sum + extraOf(c), 0)
  stats.bestCharacterColors = Math.max(0, ...extra)
  // Maestría: la de antes más la de esta partida
  const mastery = { ...progress.mastery }
  if (run && masteryTotal(run.relics)) {
    const own = { ...mastery[run.character] }
    for (const id of MASTERY_IDS) if (run.relics![id]) own[id] = (own[id] ?? 0) + run.relics![id]!
    mastery[run.character] = own
  }
  stats.masteryByCharacter = masteryTotals(mastery)
  const gained = ACHIEVEMENTS.filter((a) => !progress.achievements[a.id] && metricValue(stats, a) >= a.goal)
  if (!gained.length && !colors.length && !commit) return { achievements: [], colors, missions: [] }
  const now = Date.now()
  for (const a of gained) {
    progress.achievements[a.id] = now
    unlockByAchievement(progress, a.id)
  }
  let missions: MissionDef[] = []
  if (commit) {
    progress.stats = stats
    progress.mastery = mastery
    if (run) {
      remember(accountId, progress, run, now)
      missions = addToMissions(progress, run)
    }
  }
  saveProgress(accountId, progress)
  return { achievements: gained, colors, missions }
}

/** Lo guardado más la partida en curso, sin guardar nada (para mostrar el progreso) */
export const currentStats = (accountId: string): AchievementStats => readProgress(accountId).stats
