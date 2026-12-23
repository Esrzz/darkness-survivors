/**
 * Dibujo en tandas: lo que aparece de a cientos (enemigos, gemas, barras, chispas, números) se junta en una lista y la placa
 * de video lo dibuja de una sola vez con WebGL; después esa imagen se copia sobre el lienzo de siempre. Con mil enemigos,
 * hacerlo de a uno con `drawImage` dejaba al navegador en unos 70 cuadros por segundo aunque al procesador le sobrara tiempo.
 *
 * Todos los dibujos viven en una sola hoja (`Cell`: su lugar en ella), que se va llenando a medida que hacen falta. Si no hay
 * WebGL (o se pierde), se dibuja lo mismo de a uno desde esa hoja.
 */

/** Lugar de un dibujo en la hoja, en píxeles de la hoja */
export interface Cell {
  u: number
  v: number
  w: number
  h: number
}

/** Cuánto aclara el destello de un golpe (la misma mezcla que el `mix` de FRAGMENT) */
const TINT = 'rgba(255, 255, 255, 0.72)'
/** Números por dibujo: sus cuatro esquinas, lugar en la hoja, y opacidad, tinte y si suma luz */
const STRIDE = 15
/** Aire entre dibujos vecinos de la hoja */
const GAP = 2

const VERTEX = `#version 300 es
in vec4 upper; in vec4 lower; in vec4 place; in vec3 look;
uniform vec2 screen; uniform float sheet;
out vec2 at; flat out vec3 how;
void main() {
  vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec4 side = k.y > 0.5 ? lower : upper;
  vec2 p = k.x > 0.5 ? side.zw : side.xy;
  at = (place.xy + place.zw * k) / sheet;
  how = look;
  gl_Position = vec4(p.x / screen.x * 2.0 - 1.0, 1.0 - p.y / screen.y * 2.0, 0.0, 1.0);
}`
// Colores ya multiplicados por su opacidad; el que suma luz sale con opacidad 0, así se suma a lo que haya debajo
const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D art;
in vec2 at; flat in vec3 how;
out vec4 color;
void main() {
  vec4 c = texture(art, at);
  c.rgb = mix(c.rgb, vec3(c.a), how.y * 0.72);
  c *= how.x;
  color = vec4(c.rgb, c.a * (1.0 - how.z));
}`

interface Gpu {
  canvas: HTMLCanvasElement
  gl: WebGL2RenderingContext
  buffer: WebGLBuffer
  screen: WebGLUniformLocation
  sheet: WebGLUniformLocation
  /** Bytes reservados en `buffer`, y de qué tanda es la hoja cargada */
  room: number
  owner: Batch | null
}

// Uno solo para toda la página: los navegadores limitan cuántos lienzos WebGL puede haber
let gpu: Gpu | null | undefined

function createGpu(): Gpu | null {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: true })
    if (!gl) return null
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      gpu = null
    })
    canvas.addEventListener('webglcontextrestored', () => (gpu = undefined))
    const program = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
    gl.useProgram(program)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR)
    const buffer = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    let offset = 0
    for (const [name, size] of [['upper', 4], ['lower', 4], ['place', 4], ['look', 3]] as const) {
      const spot = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(spot)
      gl.vertexAttribPointer(spot, size, gl.FLOAT, false, STRIDE * 4, offset * 4)
      gl.vertexAttribDivisor(spot, 1)
      offset += size
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    return { canvas, gl, buffer, screen: gl.getUniformLocation(program, 'screen')!, sheet: gl.getUniformLocation(program, 'sheet')!, room: 0, owner: null }
  } catch {
    return null
  }
}

export class Batch {
  /** Píxeles de la hoja por cada píxel del juego (con tope: en pantallas muy densas la hoja no alcanzaría) */
  readonly scale: number
  private sheet: HTMLCanvasElement
  private paper: CanvasRenderingContext2D
  private cells = new Map<string, Cell>()
  /** Lo que otros arman con dibujos de la hoja (cuadros de un enemigo, cifras): se olvida si la hoja empieza de nuevo */
  readonly memo = new Map<string, unknown>()
  /** Dibujos agregados que todavía no se mandaron a la placa, y si la hoja se llenó (empieza de nuevo en la próxima tanda) */
  private pending: { image: HTMLCanvasElement; cell: Cell }[] = []
  private full = false
  private version = 0
  // Estantes de la hoja: se llena de izquierda a derecha y, al llegar al borde, se baja
  private shelfX = 0
  private shelfY = 0
  private shelfHeight = 0
  private data = new Float32Array(STRIDE * 2048)
  private count = 0
  private camX = 0
  private camY = 0
  private dpr = 1
  /** Copia de la hoja teñida de rojo, solo para dibujar sin WebGL */
  private red: { canvas: HTMLCanvasElement; version: number } | null = null

  constructor(dpr: number) {
    this.scale = Math.min(dpr, 2)
    this.sheet = document.createElement('canvas')
    this.sheet.width = this.sheet.height = dpr > 1.2 ? 4096 : 2048
    this.paper = this.sheet.getContext('2d')!
  }

  /** El dibujo `key`; si no está en la hoja lo agrega, con `paint` pintando en un lienzo de `width` × `height` píxeles del juego */
  cell(key: string, width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): Cell {
    const cached = this.cells.get(key)
    if (cached) return cached
    const w = Math.ceil(width * this.scale)
    const h = Math.ceil(height * this.scale)
    // Se pinta aparte: así nada se sale de su lugar
    const own = document.createElement('canvas')
    own.width = w
    own.height = h
    const ctx = own.getContext('2d')!
    ctx.scale(this.scale, this.scale)
    ctx.imageSmoothingQuality = 'high'
    paint(ctx)
    if (this.shelfX + w > this.sheet.width) {
      this.shelfX = 0
      this.shelfY += this.shelfHeight + GAP
      this.shelfHeight = 0
    }
    if (this.shelfY + h > this.sheet.height) {
      // No entra más: esta tanda va sin este dibujo y la próxima empieza la hoja de nuevo
      this.full = true
      return { u: 0, v: 0, w: 0, h: 0 }
    }
    const cell = { u: this.shelfX, v: this.shelfY, w, h }
    this.paper.drawImage(own, cell.u, cell.v)
    this.shelfX += w + GAP
    this.shelfHeight = Math.max(this.shelfHeight, h)
    this.version++
    this.pending.push({ image: own, cell })
    this.cells.set(key, cell)
    return cell
  }

  /** Un color liso, para barras y chispas */
  solid(color: string): Cell {
    const cached = this.cells.get(color)
    if (cached) return cached
    const c = this.cell(color, 6, 6, (ctx) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 6, 6)
    })
    // Se usa solo el centro: en los bordes se mezclaría con lo transparente
    const inner = { u: c.u + 2, v: c.v + 2, w: 1, h: 1 }
    this.cells.set(color, inner)
    return inner
  }

  /** Empieza una tanda; lo que se agregue va en coordenadas del mapa */
  begin(camX: number, camY: number, dpr: number): void {
    if (this.full) {
      this.full = false
      this.paper.clearRect(0, 0, this.sheet.width, this.sheet.height)
      this.cells.clear()
      this.memo.clear()
      this.pending.length = 0
      this.shelfX = this.shelfY = this.shelfHeight = 0
      this.version++
      if (gpu?.owner === this) gpu.owner = null
    }
    this.count = 0
    this.camX = camX
    this.camY = camY
    this.dpr = dpr
  }

  /** Un dibujo derecho, con su esquina de arriba a la izquierda en (x, y) */
  rect(cell: Cell, x: number, y: number, width: number, height: number, alpha = 1, glow = 0): void {
    this.push(cell, (x - this.camX) * this.dpr, (y - this.camY) * this.dpr, width * this.dpr, 0, 0, height * this.dpr, alpha, 0, glow)
  }

  /**
   * Un dibujo girado (`cos`, `sin`) alrededor de (x, y): su esquina queda a (left, top) de ese punto. `mirror` -1 lo espeja.
   * `red`: cuánto se aclara (destello de un golpe), de 0 a 1. `glow`: 1 si suma luz en vez de tapar.
   */
  sprite(cell: Cell, x: number, y: number, cos: number, sin: number, mirror: number, left: number, top: number, width: number, height: number, alpha = 1, red = 0, glow = 0): void {
    const d = this.dpr
    const c = cos * d
    const s = sin * d
    this.push(cell, (x - this.camX) * d + mirror * c * left - s * top, (y - this.camY) * d + mirror * s * left + c * top, mirror * c * width, mirror * s * width, -s * height, c * height, alpha, red, glow)
  }

  /**
   * Una cinta que sigue `points` (en el mapa), con `half` de medio ancho en cada punto y el dibujo atravesado (se repite el
   * mismo a lo largo). Los tramos comparten sus bordes: no se superponen, así que sumar luz no deja manchas en las uniones.
   */
  ribbon(cell: Cell, points: { x: number; y: number }[], half: (i: number) => number, alpha: (i: number) => number, glow: number): void {
    const n = points.length
    if (n < 2) return
    const d = this.dpr
    const strip = { u: cell.u + cell.w / 2, v: cell.v, w: 0, h: cell.h }
    let ax = 0
    let ay = 0
    for (let i = 0; i < n; i++) {
      // Hacia afuera: perpendicular al promedio de los dos tramos que se unen acá
      const p = points[i]
      const a = points[Math.max(0, i - 1)]
      const b = points[Math.min(n - 1, i + 1)]
      const long = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const nx = (-(b.y - a.y) / long) * half(i)
      const ny = ((b.x - a.x) / long) * half(i)
      const x0 = (p.x + nx - this.camX) * d
      const y0 = (p.y + ny - this.camY) * d
      const x1 = (p.x - nx - this.camX) * d
      const y1 = (p.y - ny - this.camY) * d
      if (i) this.corners(strip, ax, ay, x0, y0, this.lastX, this.lastY, x1, y1, alpha(i - 1), 0, glow)
      ax = x0
      ay = y0
      this.lastX = x1
      this.lastY = y1
    }
  }
  private lastX = 0
  private lastY = 0

  private push(cell: Cell, x: number, y: number, ax: number, ay: number, bx: number, by: number, alpha: number, red: number, glow: number): void {
    this.corners(cell, x, y, x + ax, y + ay, x + bx, y + by, x + ax + bx, y + ay + by, alpha, red, glow)
  }

  /** Las cuatro esquinas, en píxeles de pantalla: arriba izquierda y derecha, abajo izquierda y derecha */
  private corners(cell: Cell, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, alpha: number, red: number, glow: number): void {
    let o = this.count * STRIDE
    if (o + STRIDE > this.data.length) {
      const more = new Float32Array(this.data.length * 2)
      more.set(this.data)
      this.data = more
    }
    const d = this.data
    d[o++] = x0
    d[o++] = y0
    d[o++] = x1
    d[o++] = y1
    d[o++] = x2
    d[o++] = y2
    d[o++] = x3
    d[o++] = y3
    d[o++] = cell.u
    d[o++] = cell.v
    d[o++] = cell.w
    d[o++] = cell.h
    d[o++] = Math.max(0, Math.min(1, alpha))
    d[o++] = red
    d[o] = glow
    this.count++
  }

  /** Dibuja la tanda sobre `ctx` (no le cambia nada de lo que tenía configurado) */
  flush(ctx: CanvasRenderingContext2D): void {
    if (!this.count) return
    if (gpu === undefined) gpu = createGpu()
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    if (gpu && !gpu.gl.isContextLost()) {
      this.drawGpu(gpu, ctx.canvas.width, ctx.canvas.height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(gpu.canvas, 0, 0)
    } else this.drawOneByOne(ctx)
    ctx.restore()
    this.count = 0
  }

  private drawGpu(g: Gpu, width: number, height: number): void {
    const { gl, canvas } = g
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.uniform2f(g.screen, width, height)
    gl.uniform1f(g.sheet, this.sheet.width)
    if (g.owner !== this) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sheet)
      g.owner = this
    } else for (const { image, cell } of this.pending) gl.texSubImage2D(gl.TEXTURE_2D, 0, cell.u, cell.v, gl.RGBA, gl.UNSIGNED_BYTE, image)
    this.pending.length = 0
    if (g.room < this.data.byteLength) {
      g.room = this.data.byteLength
      gl.bufferData(gl.ARRAY_BUFFER, g.room, gl.STREAM_DRAW)
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * STRIDE)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count)
  }

  private drawOneByOne(ctx: CanvasRenderingContext2D): void {
    this.pending.length = 0
    if (gpu) gpu.owner = null
    if (!this.red || this.red.version !== this.version) {
      const canvas = this.red?.canvas ?? document.createElement('canvas')
      canvas.width = canvas.height = this.sheet.width
      const c = canvas.getContext('2d')!
      c.drawImage(this.sheet, 0, 0)
      c.globalCompositeOperation = 'source-atop'
      c.fillStyle = TINT
      c.fillRect(0, 0, canvas.width, canvas.height)
      this.red = { canvas, version: this.version }
    }
    const d = this.data
    for (let i = 0, o = 0; i < this.count; i++, o += STRIDE) {
      ctx.setTransform(d[o + 2] - d[o], d[o + 3] - d[o + 1], d[o + 4] - d[o], d[o + 5] - d[o + 1], d[o], d[o + 1])
      ctx.globalCompositeOperation = d[o + 14] ? 'lighter' : 'source-over'
      const [u, v, , h, alpha, red] = d.subarray(o + 8, o + 14)
      const w = d[o + 10] || 1 // (las cintas usan una sola columna del dibujo)
      if (!h) continue
      if (red < 1) {
        ctx.globalAlpha = alpha
        ctx.drawImage(this.sheet, u, v, w, h, 0, 0, 1, 1)
      }
      if (red > 0) {
        ctx.globalAlpha = alpha * red
        ctx.drawImage(this.red.canvas, u, v, w, h, 0, 0, 1, 1)
      }
    }
  }
}
