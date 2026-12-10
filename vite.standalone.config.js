// Compilación en un único index.html autocontenido (JS, CSS, fuentes, escudos y banderas en línea).
// Se abre con doble clic, sin servidor y sin conexión a internet.
//   npm run build:standalone  →  ../index.html
//
// Los datos grandes del «Mundo» (world.json ~17 MB y crests.json ~25 MB) no pasan por el empaquetador: se importan como
// módulos virtuales que leen un <script> del HTML y scripts/inject_data.mjs inserta esos bloques en el HTML ya compilado.
// Así la compilación necesita muy poca memoria. world.json va comprimido (gzip + base64, ~4 MB): se descomprime al
// cargar con fflate (síncrono, sin esperar a nada); los escudos ya son WebP y van tal cual.
import fs from 'node:fs'
import crypto from 'node:crypto'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const DATA = { 'world/world.json': 'mfc-world', 'world/crests.json': 'mfc-crests', 'world/comp_logos.json': 'mfc-logos' }
// Dos formas de llevar los datos (ver scripts/inject_data.mjs):
//  · index.html autocontenido (por defecto): van dentro del HTML en bloques <script> y se leen de ahí;
//  · versión web (MFC_DATA=fetch, scripts/build_web.mjs): van en archivos aparte (data/world.bin, data/crests.json) que
//    el juego descarga al arrancar. El HTML queda en unos 4 MB y Safari no guarda 20 MB de texto de la página en
//    memoria toda la partida (en iPhone, unos 85 MB menos).
const FETCH = process.env.MFC_DATA === 'fetch'
const FILES = { 'mfc-world': 'data/world.bin', 'mfc-crests': 'data/crests.json', 'mfc-logos': 'data/logos.json' }
// en la dirección de los datos va la huella de su contenido (data/world.bin?v=<huella>), que pone scripts/inject_data.mjs
// al escribirlos: solo cambia cuando cambian los datos, así que al actualizar el juego no se vuelven a descargar si no
// han cambiado (y la copia para jugar sin conexión sigue valiendo)
const dataMark = (key) => `__MFC_V_${key.replace(/-/g, '_')}__`
// jugadores guardados por columnas: se rehacen las filas (con el nombre corto deducido cuando falta)
const ROWS = `if (data.playerCols) {
  const F = data.playerFields, C = data.playerCols, n = C[F[0]].length
  const rows = new Array(n)
  const iName = F.indexOf('name'), iShort = F.indexOf('short')
  for (let r = 0; r < n; r++) {
    const row = new Array(F.length)
    for (let i = 0; i < F.length; i++) row[i] = C[F[i]][r]
    if (iShort >= 0 && row[iShort] == null) { const parts = String(row[iName]).split(' '); row[iShort] = parts.length === 1 ? row[iName] : parts.slice(1).join(' ') }
    rows[r] = row
  }
  data.players = rows
  delete data.playerCols
}`
function inlineData() {
  return {
    name: 'mfc-inline-data',
    enforce: 'pre',
    resolveId(src) {
      for (const [k, id] of Object.entries(DATA)) if (src.endsWith(k)) return '\0' + id
      return null
    },
    load(id) {
      if (!id.startsWith('\0mfc-')) return null
      const key = id.slice(1)
      if (FETCH && key === 'mfc-crests' && process.env.MFC_CRESTS === 'files') {
        // (opcional, MFC_CRESTS=files) escudos en archivos sueltos (crests/<id>.webp): el navegador solo descarga los que
        // salen en pantalla, pero en Safari gasta MÁS memoria que llevarlos todos en crests.json (medido: ~950 MB frente
        // a ~715 MB en reposo), así que por defecto van en crests.json. «=<id>» (filiales) se mantiene igual.
        const all = JSON.parse(fs.readFileSync(new URL('./src/data/world/crests.json', import.meta.url), 'utf8'))
        const out = {}
        for (const [k, src] of Object.entries(all)) out[k] = src[0] === '=' ? src : `crests/${k}.webp?v=${crypto.createHash('md5').update(src).digest('hex').slice(0, 8)}`
        return `export default ${JSON.stringify(out)}\n`
      }
      if (FETCH) {
        const gz = key === 'mfc-world'
        return `import { gunzipSync } from 'fflate'
async function get(url) {
  // jugar sin conexión (web/sw.js): la página le dice al service worker qué datos guardar, y la primera vez se espera
  // (como mucho 2,5 s, ver scripts/build_web.mjs) a que controle la página para que los guarde ya en esta descarga
  ;(globalThis.__mfcFiles = globalThis.__mfcFiles || []).push(url)
  try { if (globalThis.__mfcSW) await globalThis.__mfcSW } catch (e) { /* sin service worker */ }
  let err
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { cache: 'force-cache' }); if (r.ok) return r; err = new Error('HTTP ' + r.status) } catch (e) { err = e }
    await new Promise((res) => setTimeout(res, 800 * (i + 1)))
  }
  throw new Error('no se han podido descargar los datos del juego (' + ((err && err.message) || err) + '). Revisa la conexión y recarga')
}
${gz ? `const res = await get(${JSON.stringify(FILES[key] + '?v=' + dataMark(key))})
const bytes = new Uint8Array(await res.arrayBuffer())
let txt
// Descompresión nativa fuera del hilo principal cuando existe; fflate mantiene Safari antiguo y otros navegadores.
try {
  if (typeof DecompressionStream === 'undefined') throw new Error('sin descompresión nativa')
  txt = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
} catch (e) { txt = new TextDecoder().decode(gunzipSync(bytes)) }
const data = JSON.parse(txt)
txt = null
${ROWS}` : `// Los escudos/logos son visuales: no bloquean la portada ni la selección de carrera.
const data = {}
const ready = get(${JSON.stringify(FILES[key] + '?v=' + dataMark(key))}).then(r => r.json()).then(loaded => {
  Object.assign(data, loaded)
  globalThis.__mfcAssetRevision = (globalThis.__mfcAssetRevision || 0) + 1
  try { window.dispatchEvent(new Event('mfc-assets-ready')) } catch (e) { /* nada */ }
}).catch(e => { console.warn('No se han podido cargar las imágenes del juego', e) })
;(globalThis.__mfcAssetPromises = globalThis.__mfcAssetPromises || []).push(ready)`}
export default data
`
      }
      const el = JSON.stringify(key)
      return `import { gunzipSync } from 'fflate'
const el = document.getElementById(${el})
let txt = el.textContent
if (el.dataset.enc === 'gzip-base64') {
  const bin = atob(txt.trim())
  const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  txt = new TextDecoder().decode(gunzipSync(u8))
}
const data = JSON.parse(txt)
${ROWS}
el.remove()
export default data
`
    },
  }
}

export default defineConfig({
  // identificador de la compilación: la versión web lo compara con version.json para avisar de que hay una nueva
  define: { __MFC_BUILD__: JSON.stringify(process.env.MFC_BUILD || 'local') },
  base: './',
  publicDir: false,
  plugins: [inlineData(), react(), tailwindcss(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    outDir: FETCH ? 'build/web-html' : 'build/standalone',
    // la versión web espera a los datos con «await» en el nivel superior del módulo (Safari 15+, Chrome 89+)
    ...(FETCH ? { target: ['es2022', 'safari15', 'chrome100', 'firefox100', 'edge100'] } : {}),
    emptyOutDir: true,
    assetsInlineLimit: () => true,
    chunkSizeWarningLimit: 100000,
    cssCodeSplit: false,
    modulePreload: false,
    reportCompressedSize: false,
  },
})
