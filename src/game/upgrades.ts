// Mejoras que se eligen al subir de nivel: armas (nuevas o subir una que ya se tiene) y pasivas.
// Para agregar otra arma o pasiva: su entrada en WEAPONS / PASSIVES y el efecto donde se usa.
import type { Game } from './engine'
import { createWeapon, type WeaponId } from './weapons'

export type PassiveId = 'reloj' | 'guantelete'

export interface Passive {
  id: PassiveId
  level: number
}

/** Cada jugador puede tener hasta esto */
export const MAX_WEAPONS = 8
export const MAX_PASSIVES = 8
/** Cuántas opciones se ofrecen al subir de nivel (salen menos si no alcanzan) */
export const CHOICES_PER_LEVEL = 3

export const WEAPONS: Record<WeaponId, { name: string; maxLevel: number }> = {
  tajo: { name: 'Tajo', maxLevel: 8 },
  daga: { name: 'Daga', maxLevel: 8 },
}

export const PASSIVES: Record<PassiveId, { name: string; maxLevel: number }> = {
  reloj: { name: 'Reloj de arena', maxLevel: 5 },
  guantelete: { name: 'Guantelete de hierro', maxLevel: 5 },
}

/** Qué da cada nivel de pasiva */
const COOLDOWN_PER_LEVEL = 0.1 // Reloj de arena: cada nivel acorta la espera entre ataques un 10 %
const DAMAGE_PER_LEVEL = 0.2 // Guantelete de hierro: cada nivel suma un 20 % de daño

export interface Choice {
  kind: 'weapon' | 'passive'
  id: WeaponId | PassiveId
  name: string
  /** Nivel que tendrá al elegirla (1 si es nueva) */
  level: number
}

const passiveLevel = (passives: Passive[], id: PassiveId) => passives.find((p) => p.id === id)?.level ?? 0

/** Multiplicadores que las pasivas le dan a todas las armas. */
export function passiveBonus(passives: Passive[]): { damage: number; cooldown: number } {
  return {
    damage: 1 + DAMAGE_PER_LEVEL * passiveLevel(passives, 'guantelete'),
    cooldown: Math.max(0.2, 1 - COOLDOWN_PER_LEVEL * passiveLevel(passives, 'reloj')),
  }
}

/** Arma o pasiva que se puede ofrecer ahora, mezcladas y recortadas a CHOICES_PER_LEVEL. */
export function buildChoices(game: Game): Choice[] {
  const { weapons, passives } = game.player
  const pool: Choice[] = []
  for (const id of Object.keys(WEAPONS) as WeaponId[]) {
    const owned = weapons.find((w) => w.id === id)
    if (owned ? owned.level < WEAPONS[id].maxLevel : weapons.length < MAX_WEAPONS) {
      pool.push({ kind: 'weapon', id, name: WEAPONS[id].name, level: (owned?.level ?? 0) + 1 })
    }
  }
  for (const id of Object.keys(PASSIVES) as PassiveId[]) {
    const owned = passives.find((p) => p.id === id)
    if (owned ? owned.level < PASSIVES[id].maxLevel : passives.length < MAX_PASSIVES) {
      pool.push({ kind: 'passive', id, name: PASSIVES[id].name, level: (owned?.level ?? 0) + 1 })
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(game.rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, CHOICES_PER_LEVEL)
}

/** Ofrece las opciones del próximo nivel pendiente; si no queda nada para ofrecer, descarta los niveles que faltan. */
export function offerChoices(game: Game): void {
  if (game.choices || game.pendingLevels <= 0) return
  const choices = buildChoices(game)
  if (choices.length === 0) {
    game.pendingLevels = 0
    return
  }
  game.choices = choices
}

/** Aplica la opción elegida (`index` dentro de `game.choices`) y ofrece la siguiente si se subieron varios niveles juntos. */
export function applyChoice(game: Game, index: number): void {
  const choice = game.choices?.[index]
  if (!choice) return
  const p = game.player
  if (choice.kind === 'weapon') {
    const owned = p.weapons.find((w) => w.id === choice.id)
    if (owned) owned.level = choice.level
    else p.weapons.push(createWeapon(choice.id as WeaponId))
  } else {
    const owned = p.passives.find((x) => x.id === choice.id)
    if (owned) owned.level = choice.level
    else p.passives.push({ id: choice.id as PassiveId, level: 1 })
  }
  game.choices = null
  game.pendingLevels--
  offerChoices(game)
}
