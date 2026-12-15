/**
 * Hilo aparte que comprime las fotos de la partida que el anfitrión manda a cada invitado, así la compresión no le quita
 * tiempo al dibujo. Las devuelve en el mismo orden en que llegan.
 */
import { deflateSync } from 'fflate'

export type SnapshotJob = { to: string; raw: ArrayBuffer }
export type SnapshotDone = { to: string; packed: ArrayBuffer }

const worker = self as unknown as Worker
worker.onmessage = (event: MessageEvent<SnapshotJob>) => {
  const { to, raw } = event.data
  const packed = deflateSync(new Uint8Array(raw), { level: 3 })
  const out = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength) as ArrayBuffer
  worker.postMessage({ to, packed: out } satisfies SnapshotDone, [out])
}
