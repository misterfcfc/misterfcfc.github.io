// Pixeleven · service worker: el juego se puede abrir y jugar SIN INTERNET (icono en la pantalla de inicio, acceso
// directo o la propia web), con la última versión que arrancó bien en ese móvil.
//
//  · index.html: primero la red (así llegan las versiones nuevas). Sin conexión, o si el servidor no contesta en 10 s,
//    la copia guardada. Al entrar con «?v=<otra versión>» (botón «Actualizar») se espera más a la red (15 s).
//  · data/world.bin y data/crests.json llevan en la dirección la huella de su contenido (?v=…): una dirección siempre
//    tiene el mismo contenido, así que si ya están guardados se usan sin descargar nada (también al actualizar el juego,
//    si los datos no han cambiado).
//  · La copia de index.html solo se cambia cuando el juego ha ARRANCADO BIEN con la versión nueva (mensaje «mfc-ready»
//    de la página, src/lib/offline.js): nunca queda guardada una versión a medias, sin sus datos. Entonces se borran
//    los datos de versiones anteriores.
//  · version.json (aviso de versión nueva) y cualquier otra dirección (p. ej. otras webs de la misma cuenta, como
//    /Inazuma-Draft-/) van directas a la red: aquí no se tocan.
// La partida no está aquí: va en IndexedDB y no depende de este archivo.
'use strict'
const SHELL = 'mfc-shell-v1' // index.html de la última versión que arrancó bien (clave: la dirección del juego)
const NEXT = 'mfc-next-v1' // index.html recién descargado que todavía no ha arrancado
const DATA = 'mfc-data-v1' // data/…?v=<huella>
const STATIC = 'mfc-static-v3' // manifiesto e iconos
const KEEP = [SHELL, NEXT, DATA, STATIC]
const BASE = new URL('./', self.location.href).href
const BASE_PATH = new URL(BASE).pathname
const STATICS = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/pixeleven-icon-192.png', 'icons/pixeleven-icon-512.png', 'icons/pixeleven-maskable-512.png', 'icons/pixeleven-apple-touch-icon.png'].map((u) => new URL(u, BASE).href)
const WAIT = 10000 // espera normal a la red antes de abrir la copia guardada
const WAIT_UPDATE = 20000 // al pulsar «Actualizar» («?v=<otra versión>»)
const Q = { ignoreVary: true }
const tag = (b) => '<meta name="mfc-build" content="' + b + '"'

self.addEventListener('install', () => { self.skipWaiting() })

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try { for (const k of await caches.keys()) if (k.startsWith('mfc-') && !KEEP.includes(k)) await caches.delete(k) } catch (e) { /* sin caché */ }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || req.headers.has('range')) return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE_PATH)) return
  const rel = url.pathname.slice(BASE_PATH.length)
  if (req.mode === 'navigate') {
    if (rel === '' || rel === 'index.html') event.respondWith(page(event, url))
  } else if (/^data\/[\w.-]+$/.test(rel) && url.searchParams.has('v')) {
    event.respondWith(data(event, req))
  } else if (STATICS.includes(url.origin + url.pathname)) {
    event.respondWith(asset(event, req))
  }
})

async function page(event, url) {
  let shell = null
  try { shell = (await (await caches.open(SHELL)).match(BASE, Q)) || null } catch (e) { /* sin caché */ }
  const have = shell ? shell.headers.get('x-mfc-build') || '' : ''
  const net = fetch(event.request, { cache: 'no-store' })
  // la página recién descargada se aparta hasta que el juego arranque bien con ella (ver promote)
  event.waitUntil(net.then((res) => {
    if (!res.ok || res.type !== 'basic' || res.redirected) return
    const etag = res.headers.get('etag')
    if (etag && shell && shell.headers.get('x-mfc-etag') === etag) return // la misma que ya está guardada
    const copy = res.clone()
    return caches.open(NEXT).then((c) => c.put(BASE, copy))
  }).catch(() => {}))
  const good = (res) => res && res.ok && res.type === 'basic'
  const v = url.searchParams.get('v') || ''
  // sin copia guardada no hay alternativa: se espera a la red lo que haga falta
  const wait = !shell ? 0 : v !== '' && v !== have ? WAIT_UPDATE : WAIT
  try {
    const res = await (wait ? Promise.race([net, new Promise((r) => setTimeout(r, wait))]) : net)
    if (good(res) || (res && !shell)) return res
  } catch (e) { /* sin conexión */ }
  if (shell) return shell
  try { return await net } catch (e) { return offline() }
}

async function data(event, req) {
  let cache = null
  try {
    cache = await caches.open(DATA)
    const hit = await cache.match(req, Q)
    if (hit) return hit
  } catch (e) { /* sin caché */ }
  const res = await fetch(req)
  if (cache && res.ok && res.type === 'basic') {
    const copy = res.clone()
    event.waitUntil(cache.put(req, copy).catch(() => {}))
  }
  return res
}

async function asset(event, req) {
  let cache = null
  let hit = null
  try { cache = await caches.open(STATIC); hit = (await cache.match(req, { ignoreSearch: true, ignoreVary: true })) || null } catch (e) { /* sin caché */ }
  // El navegador consulta el manifiesto para renovar nombre e icono de la app.
  // Preferir siempre la red evita servir una identidad antigua desde caché;
  // si no hay conexión conservamos la copia local.
  const manifest = new URL(req.url).pathname === BASE_PATH + 'manifest.webmanifest'
  const net = fetch(req, manifest ? {cache:'no-store'} : undefined).then((res) => {
    if (!cache || !res.ok || res.type !== 'basic') return res
    const copy = res.clone()
    return cache.put(req, copy).then(() => res, () => res)
  })
  if (manifest) {
    try { const fresh = await net; if (fresh.ok || !hit) return fresh } catch (e) { /* sin conexión */ }
    if (hit) return hit
    throw new Error('Manifiesto no disponible')
  }
  if (hit) { event.waitUntil(net.catch(() => {})); return hit }
  return net
}

// La página avisa cuando el juego lleva unos segundos funcionando: se guarda esta versión (de una en una si hay varias
// pestañas) y se le contesta con «mfc-offline»
let queue = Promise.resolve()
self.addEventListener('message', (event) => {
  const m = event.data
  if (!m || m.type !== 'mfc-ready' || typeof m.build !== 'string' || !m.build) return
  const src = event.source
  const job = queue.then(() => promote(m))
  queue = job.catch(() => {})
  event.waitUntil(job.then(
    (r) => { try { if (src) src.postMessage(Object.assign({ type: 'mfc-offline', build: m.build, ok: true }, r)) } catch (e) { /* pestaña cerrada */ } },
    (err) => { try { if (src) src.postMessage({ type: 'mfc-offline', build: m.build, ok: false, error: String((err && err.message) || err) }) } catch (e) { /* pestaña cerrada */ } },
  ))
})

async function promote(m) {
  const files = Array.from(new Set((Array.isArray(m.data) ? m.data : []).map((u) => new URL(String(u), BASE).href))).filter((u) => u.startsWith(BASE + 'data/'))
  if (!files.length) throw new Error('faltan los datos')
  const shell = await caches.open(SHELL)
  const cur = await shell.match(BASE, Q)
  const curBuild = cur ? cur.headers.get('x-mfc-build') || '' : ''
  const data = await caches.open(DATA)
  for (const u of files) {
    if (await data.match(u, Q)) continue
    const res = await fetch(u, { cache: 'force-cache' })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    await data.put(u, res)
  }
  if (curBuild !== m.build) {
    const next = await caches.open(NEXT)
    let res = await next.match(BASE, Q)
    let html = res ? await res.text() : ''
    if (html.indexOf(tag(m.build)) < 0) {
      // (la primera vez la página no pasó por aquí) se pide al servidor, que dice cuál es la versión de verdad: una
      // pestaña antigua que avise tarde nunca vuelve atrás la copia guardada, porque el servidor ya tiene otra
      const page = typeof m.page === 'string' && m.page.startsWith(BASE) ? m.page : BASE
      res = await fetch(page, { cache: 'no-cache' })
      html = res.ok ? await res.text() : ''
      if (html.indexOf(tag(m.build)) < 0) throw new Error('no se ha podido guardar la página')
    }
    await shell.put(BASE, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-mfc-build': m.build, 'x-mfc-etag': res.headers.get('etag') || '' } }))
  }
  try { const next = await caches.open(NEXT); for (const k of await next.keys()) await next.delete(k) } catch (e) { /* nada */ }
  try { const keep = new Set(files); for (const k of await data.keys()) if (!keep.has(k.url)) await data.delete(k) } catch (e) { /* nada */ }
  try {
    const st = await caches.open(STATIC)
    for (const u of STATICS) {
      if (await st.match(u, { ignoreSearch: true, ignoreVary: true })) continue
      const r = await fetch(u)
      if (r.ok) await st.put(u, r)
    }
  } catch (e) { /* los iconos no hacen falta para jugar */ }
  return { files: files.length }
}

function offline() {
  const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b1310"><title>Pixeleven</title></head>' +
    '<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box;text-align:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b1310;color:#e6efe9">' +
    '<div style="width:58px;height:58px;border-radius:18px;background:#c8f23a;display:flex;align-items:center;justify-content:center"><svg viewBox="0 0 32 32" width="34" height="34"><path d="M8.5 23V10.5l7.5 7.5 7.5-7.5V23" fill="none" stroke="#0b1310" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
    '<div style="font-size:20px;font-weight:700">Pixeleven</div>' +
    '<div style="font-size:14px;color:#93a69b;max-width:300px;line-height:1.5">No hay conexión a internet.<br>Para poder jugar sin internet, abre el juego una vez con conexión: se guarda en el móvil y desde entonces funciona sin wifi.</div>' +
    '<button type="button" onclick="location.reload()" style="margin-top:4px;padding:10px 20px;border-radius:999px;border:0;background:#c8f23a;color:#0b1310;font-weight:700;font-size:14px">Reintentar</button>' +
    '</body></html>'
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
}
