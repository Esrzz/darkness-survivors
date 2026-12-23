// Estadísticas actuales de un jugador para el tablero (Tab): su personaje, lo que ganó por nivel y sus pasivas, con las
// mismas cuentas que usa la partida (ver `step` en engine.ts).
import { attackSpeedAt, BEER, growthAt, statsOf } from './characters'
import { CRIT_MULTIPLIER, drunkLeft, GEM_MAGNET, groupXp, maxHealth, PLAYER_SPEED, type Player } from './engine'
import { bonusOf } from './upgrades'

const pct = (v: number) => `${Math.round(v * 100)} %`
const num = (v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 1 })

/** Filas [nombre, valor]; `players` es el grupo entero, para la experiencia (la Sabiduría es compartida) */
export function playerStats(p: Player, players: Player[], clock: number): [string, string][] {
  const character = statsOf(p.character)
  const growth = growthAt(p.character, p.level)
  const bonus = bonusOf(p)
  return [
    ['Nivel', String(p.level)],
    ['Vida', `${Math.min(Math.round(maxHealth(p)), Math.ceil(p.health))} / ${Math.round(maxHealth(p))}`],
    ['Regeneración', `${num(bonus.regen)} por segundo`],
    ['Velocidad', `${Math.round(PLAYER_SPEED * character.speed * bonus.speed * (1 + growth.speed) + bonus.walk)}`],
    ['Velocidad de ataque', pct(attackSpeedAt(p.character, p.level, bonus.haste))],
    ['Daño', pct((bonus.damage + growth.damage) * (drunkLeft(p, clock) > 0 ? BEER.damage : 1)) + (bonus.hit ? ` +${bonus.hit.toLocaleString('es-AR', { maximumFractionDigits: 2 })}` : '')],
    ['Crítico', `${num((growth.crit + bonus.crit) * 100)} % (×${num(CRIT_MULTIPLIER + bonus.critDamage + growth.critDamage)})`],
    ['Área', pct(bonus.size * (1 + growth.area))],
    ['Velocidad de proyectil', pct(bonus.shot * (1 + growth.shot))],
    ['Proyectiles extra', `+${bonus.extra}`],
    ['Experiencia', pct(groupXp(players))],
    ['Daño recibido', pct(bonus.armor)],
    ['Robo de vida', `${num(bonus.steal * 100)} %`],
    ['Suerte', `${num(bonus.luck * 100)} %`],
    ['Empuje', pct(bonus.knock)],
    ['Resurrecciones', `${Math.max(0, bonus.graves - p.gravesUsed)}`],
    ['Imán', `${Math.round(GEM_MAGNET * bonus.magnet)} px`],
  ]
}
