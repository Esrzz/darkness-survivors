// Juego sin conexión: el navegador guarda lo que se va usando y, con el juego instalado, todo lo demás (ver src/lib/offline.ts).
// Con conexión manda siempre el servidor; lo guardado se usa cuando no responde. `FILES` y `VERSION` los escribe tools/offline.ts
// al compilar, así cada versión nueva trae un archivo distinto y el navegador la instala.
const VERSION = '__VERSION__'
/** El código del juego (con un nombre distinto en cada versión) */
const CODE = __CODE__
/** Imágenes y sonidos: los livianos y los pesados (hojas de los personajes y música) */
const LIGHT = __LIGHT__
const HEAVY = __HEAVY__
const CACHE = 'ds-juego'
/** Con una conexión mala no se espera más que esto si ya está guardado (ms) */
const PATIENCE = 4000

const isCode = (path) => path.startsWith('/assets/')
const good = (response, page) => response.status === 200 && response.type === 'basic' && (page || !(response.headers.get('content-type') || '').includes('text/html'))

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(CODE)
      await cache.add(new Request('/', { cache: 'reload' }))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const now = new Set(CODE)
      for (const request of await cache.keys()) {
        const path = new URL(request.url).pathname
        if (isCode(path) && !now.has(path)) await cache.delete(request)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/app/') || url.pathname === '/version.json' || request.headers.has('range')) return
  const page = request.mode === 'navigate'
  const key = page ? '/' : url.pathname
  event.respondWith(isCode(url.pathname) ? codeFirst(request, key) : netFirst(event, request, key, page))
})

/** El código no cambia nunca con el mismo nombre: si está guardado, no se pide */
async function codeFirst(request, key) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(key)
  if (saved) return saved
  const response = await fetch(request)
  if (good(response, false)) await cache.put(key, response.clone())
  return response
}

async function netFirst(event, request, key, page) {
  const cache = await caches.open(CACHE)
  const net = fetch(request).then((response) => {
    // Las direcciones que no existen devuelven la página del juego: solo se guarda como página
    if (good(response, page)) event.waitUntil(cache.put(key, response.clone()).catch(() => undefined))
    return response
  })
  net.catch(() => undefined)
  const saved = await cache.match(key)
  if (!saved) return net
  let timer
  const late = new Promise((resolve) => (timer = setTimeout(() => resolve(saved), PATIENCE)))
  return Promise.race([net.catch(() => saved), late]).finally(() => clearTimeout(timer))
}

/** Con el juego instalado: guarda lo que falta, de a pocos archivos, una sola vez por versión */
let filling = null
/** Quienes esperan el avance (la aplicación de Windows al actualizar) */
const waiting = new Set()
const tell = (message) => waiting.forEach((port) => port.postMessage(message))
self.addEventListener('message', (event) => {
  if (!event.data || event.data.t !== 'guardar') return
  if (event.ports[0]) waiting.add(event.ports[0])
  filling =
    filling ||
    fill(event.data.all).finally(() => {
      filling = null
      tell({ n: 100, done: true })
      waiting.clear()
    })
  event.waitUntil(filling)
})
async function fill(all) {
  const cache = await caches.open(CACHE)
  const mark = '/guardado-' + (all ? 'todo' : 'liviano')
  const done = await cache.match(mark)
  if (done && (await done.text()) === VERSION) return
  const list = all ? [...LIGHT, ...HEAVY] : [...LIGHT]
  const total = list.length
  let failed = false
  const next = async () => {
    for (let path = list.shift(); path; path = list.shift()) {
      tell({ n: Math.min(99, Math.floor(((total - list.length) / total) * 100)) })
      try {
        const response = await fetch(path)
        if (good(response, false)) await cache.put(path, response)
        else failed = true
      } catch {
        failed = true
        list.length = 0
      }
    }
  }
  await Promise.all([next(), next(), next()])
  if (!failed) await cache.put(mark, new Response(VERSION))
}
