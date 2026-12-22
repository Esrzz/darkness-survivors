import { useSyncExternalStore } from 'react'

/**
 * DualSense por Bluetooth, leído directo (WebHID). Cuando otro programa (Steam, DS4Windows) le habla por Bluetooth, el
 * control pasa a mandar los botones en un formato más largo (el informe 0x31) que Chrome no entiende: figura conectado
 * pero no responde. Por cable no pasa. Acá se leen los dos formatos. El navegador pide permiso una sola vez.
 */

/** Lo que usa el juego de un joystick, con los botones en el orden estándar */
export interface PadState {
  id: string
  buttons: readonly { pressed: boolean }[]
  axes: readonly number[]
}

interface HidDevice {
  vendorId: number
  productId: number
  productName: string
  opened: boolean
  open(): Promise<void>
  sendReport(id: number, data: Uint8Array): Promise<void>
  addEventListener(type: 'inputreport', listener: (e: { reportId: number; data: DataView }) => void): void
}
interface Hid {
  getDevices(): Promise<HidDevice[]>
  requestDevice(options: { filters: { vendorId: number; productId: number }[] }): Promise<HidDevice[]>
  addEventListener(type: 'connect' | 'disconnect', listener: (e: { device: HidDevice }) => void): void
}

const SONY = 0x054c
/** DualSense y DualSense Edge */
const PRODUCTS = [0x0ce6, 0x0df2]
/** Sin noticias durante este tiempo (ms), se da por desconectado */
const SILENCE = 1500

const hid = (): Hid | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as { hid?: Hid }).hid)
export const canReadDualSense = (): boolean => !!hid()

/**
 * Botones y palancas de un informe del control. Llega sin el número de informe. Tres formas: 0x31 (Bluetooth completo),
 * 0x01 largo (cable) y 0x01 corto (Bluetooth simple). `null`: no es ninguna.
 */
export function readDualSense(reportId: number, data: DataView): PadState | null {
  const short = reportId === 0x01 && data.byteLength < 20
  const at = reportId === 0x31 ? 1 : 0
  if ((reportId !== 0x31 && reportId !== 0x01) || data.byteLength < at + (short ? 9 : 10)) return null
  const byte = (i: number) => data.getUint8(at + i)
  const axis = (i: number) => (byte(i) / 255) * 2 - 1
  const b = short ? 4 : 7
  const l2 = byte(short ? 7 : 4)
  const r2 = byte(short ? 8 : 5)
  const [main, side, extra] = [byte(b), byte(b + 1), byte(b + 2)]
  // La cruceta: 0 arriba y sigue en el sentido del reloj; 8, suelta
  const hat = main & 15
  const on = [
    main & 0x20, main & 0x40, main & 0x10, main & 0x80, // cruz, círculo, cuadrado, triángulo
    side & 1, side & 2, l2 > 30, r2 > 30,
    side & 0x10, side & 0x20, side & 0x40, side & 0x80, // Create, Options, L3, R3
    hat === 7 || hat <= 1, hat >= 3 && hat <= 5, hat >= 5 && hat <= 7, hat >= 1 && hat <= 3,
    extra & 1, extra & 2, // PS, panel táctil
  ]
  return { id: 'DualSense', buttons: on.map((v) => ({ pressed: !!v })), axes: [axis(0), axis(1), axis(2), axis(3)] }
}

let device: HidDevice | null = null
let state: PadState | null = null
let heardAt = 0
/** Último informe recibido: solo en 0x31 se le puede mandar la vibración sin cambiarle el formato */
let mode = 0
let onInput = () => {}
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

const live = () => !!state && performance.now() - heardAt < SILENCE
/** El control leído directo, si está mandando algo */
export const dualSensePad = (): PadState | null => (live() ? state : null)
export const useDualSense = (): boolean => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => !!device)

const isOurs = (d: HidDevice) => d.vendorId === SONY && PRODUCTS.includes(d.productId)
const listening = new WeakSet<HidDevice>()

async function use(d: HidDevice): Promise<boolean> {
  try {
    if (!d.opened) await d.open()
  } catch {
    return false
  }
  if (!listening.has(d)) {
    listening.add(d)
    d.addEventListener('inputreport', (e) => {
      const next = readDualSense(e.reportId, e.data)
      if (!next) return
      device = d
      state = next
      mode = e.reportId
      heardAt = performance.now()
      onInput()
    })
  }
  device = d
  changed()
  return true
}

/** Vuelve a usar el control al que ya se le dio permiso, ahora y cada vez que se conecte. `wake`: llegó algo de él. */
export function installDualSense(wake: () => void): void {
  onInput = wake
  const api = hid()
  if (!api) return
  const known = () => void api.getDevices().then((list) => list.filter(isOurs).forEach((d) => void use(d))).catch(() => undefined)
  known()
  api.addEventListener('connect', (e) => isOurs(e.device) && void use(e.device))
  api.addEventListener('disconnect', (e) => {
    if (e.device !== device) return
    device = state = null
    changed()
    known()
  })
}

/** Pide permiso para leer el control (tiene que salir de un clic). `false`: no se eligió ninguno o no se pudo abrir. */
export async function askDualSense(): Promise<boolean> {
  const list = await hid()?.requestDevice({ filters: PRODUCTS.map((productId) => ({ vendorId: SONY, productId })) }).catch(() => [])
  const found = list?.find(isOurs)
  return !!found && use(found)
}

/** Suma de control que pide el DualSense por Bluetooth (CRC-32, con un byte fijo adelante) */
export function bluetoothSum(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of [0xa2, ...bytes]) {
    crc ^= byte
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return ~crc >>> 0
}

let turn = 0
let stopAt = 0
function motors(strong: number, weak: number): void {
  const report = new Uint8Array(78)
  report.set([0x31, (turn = (turn + 1) & 15) << 4, 0x10, 0x03, 0, Math.round(weak * 255), Math.round(strong * 255)])
  new DataView(report.buffer).setUint32(74, bluetoothSum(report.subarray(0, 74)), true)
  void device?.sendReport(0x31, report.subarray(1)).catch(() => undefined)
}

/** Vibra (fuerzas de 0 a 1). `false`: este control no se está leyendo directo por Bluetooth, que vibre el navegador. */
export function rumbleDualSense(strong: number, weak: number, time: number): boolean {
  if (!live() || mode !== 0x31) return false
  motors(strong, weak)
  const end = (stopAt = performance.now() + time)
  setTimeout(() => stopAt === end && motors(0, 0), time)
  return true
}
