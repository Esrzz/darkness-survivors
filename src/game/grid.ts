/** Distancia: `Math.hypot` cuida casos extremos que acá no pasan y es varias veces más lento */
export const hypot = (x: number, y: number): number => Math.sqrt(x * x + y * y)

/**
 * Grilla de enemigos: los reparte en celdas cuadradas una vez por paso de la simulación, así cada arma revisa solo los que
 * tiene cerca en vez de los mil. Las celdas se reciclan entre pasos (no se crea basura en cada cuadro).
 */
const CELL = 128
/**
 * Margen que se suma a cada consulta: cubre el cuerpo del enemigo (se mide desde sus pies y la cabeza queda más arriba) y
 * lo que el jefe es más ancho que los demás, y lo poco que algunos se mueven después de armar la grilla (empujones y la atracción de la Tormenta).
 */
const SLACK = 110
const OFFSET = 1 << 15
const keyOf = (cx: number, cy: number) => (cx + OFFSET) * 65536 + (cy + OFFSET)

export class Grid<T extends { x: number; y: number }> {
  private cells = new Map<number, T[]>()
  private used: T[][] = []
  private spare: T[][] = []
  private all: T[] = []
  /** Reloj del juego con que se armó (fuera de ese paso, las consultas devuelven la lista entera) */
  builtAt = NaN

  build(list: T[], clock: number): void {
    for (const cell of this.used) {
      cell.length = 0
      this.spare.push(cell)
    }
    this.used.length = 0
    this.cells.clear()
    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      const key = keyOf(Math.floor(item.x / CELL), Math.floor(item.y / CELL))
      let cell = this.cells.get(key)
      if (!cell) {
        cell = this.spare.pop() ?? []
        this.cells.set(key, cell)
        this.used.push(cell)
      }
      cell.push(item)
    }
    this.all = list
    this.builtAt = clock
  }

  /**
   * Los que pueden estar dentro del rectángulo (más el margen). Devuelve más de los justos: cada arma sigue midiendo si
   * golpea. Si el rectángulo cubre más celdas de las que tienen algo, devuelve la lista entera (es lo mismo y más rápido).
   */
  inRect(x0: number, y0: number, x1: number, y1: number): T[] {
    const cx0 = Math.floor((x0 - SLACK) / CELL)
    const cy0 = Math.floor((y0 - SLACK) / CELL)
    const cx1 = Math.floor((x1 + SLACK) / CELL)
    const cy1 = Math.floor((y1 + SLACK) / CELL)
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) >= this.cells.size) return this.all
    const out: T[] = []
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const cell = this.cells.get(keyOf(cx, cy))
        if (cell) for (let i = 0; i < cell.length; i++) out.push(cell[i])
      }
    }
    return out
  }

  /** Los que pueden estar a `r` de un punto (ver `inRect`) */
  near(x: number, y: number, r: number): T[] {
    return this.inRect(x - r, y - r, x + r, y + r)
  }
}
