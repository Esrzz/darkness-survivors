// Precios y topes de las pasivas de la Tienda: los usan el juego y el Worker (que revisa que lo guardado sea posible).

/**
 * Precio del primer nivel de cada pasiva en la tienda, según cuánto suma al daño (medido con todas las armas, al máximo:
 * Guantelete +100 %, Lente cerca de +65 % y mucho más en algunas, Reloj +50 %, Ojo +27 %, Garra +40 % junto con el Ojo) o cuánto ayuda
 * a sobrevivir o a juntar. Cada nivel vale `SHOP_STEP` veces el anterior.
 */
export const SHOP_FIRST = {
  tumba: 10000,
  lente: 8000,
  guantelete: 1500,
  reloj: 1000,
  obsidiana: 800,
  ojo: 700,
  garra: 600,
  biblia: 600,
  colmillo: 600,
  armadura: 600,
  ejecutor: 500,
  corazon: 500,
  trebol: 500,
  codicia: 500,
  rabia: 400,
  botas: 400,
  sabiduria: 400,
  pluma: 300,
  iman: 300,
  mancuernas: 300,
}
export const SHOP_STEP = 4
/** Tope de nivel en la tienda de las que no llegan al de la partida */
export const SHOP_MAX: Record<string, number> = { lente: 2, tumba: 1 }
/** Tope de nivel de las demás */
export const SHOP_LEVELS = 5
/** Lo que costaba un nivel cuando todavía no se anotaba lo pagado */
export const oldPrice = (level: number): number => 200 * 2 ** (level - 1)
