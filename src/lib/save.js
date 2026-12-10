// Guardado de la partida en IndexedDB (las partidas del «Mundo» ocupan varios MB y no caben en
// localStorage). Los jugadores se empaquetan en filas compactas para reducir el tamaño.
// Si IndexedDB no está disponible (iframes aislados, modos privados estrictos…) se guarda en memoria.

const DB = 'misterfc'
const STORE = 'saves'
const mem = new Map()
let dbPromise = null

// Algunos navegadores, en vistas previas aisladas, nunca responden al abrir IndexedDB: a los 3 s se sigue sin guardado
// (en memoria) para que el juego no se quede en «Cargando partida…»
function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 3000)
    const done = (v) => { clearTimeout(timer); resolve(v) }
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) { done(null); return }
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
      req.onsuccess = () => done(req.result)
      req.onerror = () => done(null)
      req.onblocked = () => done(null)
    } catch { done(null) }
  })
  dbPromise.then((db) => { if (!db) dbPromise = null })
  return dbPromise
}

export async function idbGet(key) {
  if (mem.has(key)) return mem.get(key)
  const db = await openDB()
  if (!db) return null
  return new Promise((resolve) => {
    setTimeout(() => resolve(null), 8000) // tampoco se espera para siempre a leer la partida
    try {
      const tx = db.transaction(STORE, 'readonly')
      const r = tx.objectStore(STORE).get(key)
      r.onsuccess = () => resolve(r.result ?? null)
      r.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
}

// Para elegir ranura es esencial distinguir entre «vacía» y «no se ha podido leer».
export async function idbReadChecked(key) {
  const db = await openDB()
  if (!db) return { ok: false, value: null }
  return new Promise(resolve => {
    let done = false
    const finish = (ok, value = null) => { if (done) return; done = true; clearTimeout(timer); resolve({ ok, value }) }
    const timer = setTimeout(() => finish(false), 10000)
    try {
      const tx = db.transaction(STORE, 'readonly'), r = tx.objectStore(STORE).get(key)
      r.onsuccess = () => finish(true, r.result ?? null)
      r.onerror = () => finish(false)
      tx.onabort = () => finish(false)
    } catch { finish(false) }
  })
}

const summaryKey = key => `${key}:summary:v1`
const summarize = s => s ? { clubId: s.clubId, club: s.clubs?.[s.clubId]?.name || 'Equipo', manager: s.manager?.name || 'Míster', year: s.seasonYear, date: s.date } : null
// getKey y resumen en una transacción coherente. Las partidas antiguas no tienen resumen: se lee la partida real.
// No se utiliza nunca el resumen para decidir si una ranura existe ni para reemplazar el guardado.
export async function idbReadSummary(key) {
  const db = await openDB()
  if (!db) return { ok: false, value: null }
  return new Promise(resolve => {
    let tx, done = false, result = null
    const finish = (ok) => { if (done) return; done = true; clearTimeout(timer); resolve({ ok, value: result }) }
    const timer = setTimeout(() => { try { tx?.abort() } catch {} finish(false) }, 10000)
    try {
      tx = db.transaction(STORE, 'readonly')
      const store = tx.objectStore(STORE)
      const exists = store.getKey(key)
      const meta = store.get(summaryKey(key))
      exists.onsuccess = () => {
        if (exists.result === undefined) return
        // Ambos requests están ordenados en la transacción. Si el resumen aún no llegó, se decide en su onsuccess.
      }
      meta.onsuccess = () => {
        if (exists.result === undefined) return
        if (meta.result?.v === 1) { result = meta.result.data; return }
        const raw = store.get(key)
        raw.onsuccess = () => { result = summarize(raw.result) }
      }
      tx.oncomplete = () => finish(true)
      tx.onerror = () => finish(false)
      tx.onabort = () => finish(false)
    } catch { finish(false) }
  })
}

export async function idbSet(key, value) {
  const db = await openDB()
  if (!db) { mem.set(key, value); return false }
  return new Promise((resolve) => {
    let tx, done = false
    const finish = (ok) => {
      if (done) return
      done = true; clearTimeout(timer)
      if (ok) mem.delete(key); else mem.set(key, value)
      resolve(ok)
    }
    // Algunos navegadores dejan IndexedDB bloqueado: abortar y avisar, no quedarse guardando indefinidamente.
    const timer = setTimeout(() => { try { tx?.abort() } catch { /* ya cerrada */ } finish(false) }, 15000)
    try {
      tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(value, key)
      // Resumen y partida se confirman o se cancelan juntos, sin afectar a la clave histórica.
      if (key.startsWith('misterfc:career:v3')) tx.objectStore(STORE).put({ v: 1, data: summarize(value) }, summaryKey(key))
      tx.oncomplete = () => finish(true)
      tx.onerror = () => finish(false)
      tx.onabort = () => finish(false)
    } catch { finish(false) }
  })
}

export async function idbDel(key) {
  const db = await openDB()
  if (!db) return false
  return new Promise((resolve) => {
    let tx, done = false
    const finish = (ok) => { if (done) return; done = true; clearTimeout(timer); if (ok) mem.delete(key); resolve(ok) }
    const timer = setTimeout(() => { try { tx?.abort() } catch {} finish(false) }, 15000)
    try {
      tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(key)
      if (key.startsWith('misterfc:career:v3')) tx.objectStore(STORE).delete(summaryKey(key))
      tx.oncomplete = () => finish(true)
      tx.onerror = () => finish(false)
      tx.onabort = () => finish(false)
    } catch { finish(false) }
  })
}

// ───────────── Empaquetado de jugadores ─────────────
const PF = ['id', 'name', 'short', 'pos', 'nat', 'flag', 'birth', 'num', 'height', 'foot', 'value', 'wage', 'contract', 'ovr', 'club', 'age', 'fitness', 'morale', 'susp', 'yAcc', 'clause', 'scouted', 'joined', 'prevOvr']
const SF = ['apps', 'starts', 'mins', 'goals', 'assists', 'yel', 'red', 'rSum', 'rN', 'cs', 'ga', 'motm']
const AF = ['ATA', 'TEC', 'TAC', 'DEF', 'CRE']
const KNOWN = new Set([...PF, 'pot', 'attrs', 'stats'])

// v2: los jugadores se guardan por columnas. Cada columna elige su formato: números enteros en Int32Array, decimales en
// Float64Array, sí/no en Int8Array, textos repetidos (posición, país, bandera, pierna…) como diccionario + índices y el
// resto como lista. Las listas de números se copian a IndexedDB como bytes (rápido y sin crear miles de objetos), así
// que guardar gasta mucha menos memoria (importante en iPhone, donde Safari cierra la página si se pasa) y ocupa menos.
const NUL_B = -1
// una columna (lista con un valor por jugador): primero se decide el formato y después se llena
function packCol(vals) {
  const n = vals.length
  const get = (i) => vals[i]
  let ints = true, nums = true, bools = true, strs = true, lo = 0, hi = 0
  for (let i = 0; i < n; i++) {
    const v = get(i)
    if (v == null) continue
    const t = typeof v
    if (t === 'number') {
      bools = false; strs = false
      if (ints) { if (Number.isInteger(v) && v > -2147483648 && v <= 2147483647) { if (v < lo) lo = v; if (v > hi) hi = v } else ints = false }
      if (v !== v) nums = false
    } else if (t === 'boolean') { ints = false; nums = false; strs = false } else if (t === 'string') { ints = false; nums = false; bools = false } else { ints = false; nums = false; bools = false; strs = false }
    if (!ints && !nums && !bools && !strs) break
  }
  if (ints) {
    // el tipo más pequeño en el que cabe (el mínimo de cada tipo queda para «null»)
    const [A, z] = lo > -128 && hi <= 127 ? [Int8Array, -128] : lo > -32768 && hi <= 32767 ? [Int16Array, -32768] : [Int32Array, -2147483648]
    const a = new A(n)
    for (let i = 0; i < n; i++) { const v = get(i); a[i] = v == null ? z : v }
    return { t: 'i', a, z }
  }
  if (nums) { const a = new Float64Array(n); for (let i = 0; i < n; i++) { const v = get(i); a[i] = v == null ? NaN : v } return { t: 'f', a } }
  if (bools) { const a = new Int8Array(n); for (let i = 0; i < n; i++) { const v = get(i); a[i] = v == null ? NUL_B : v ? 1 : 0 } return { t: 'b', a } }
  if (strs) {
    const dict = [], ix = new Map(), max = n / 3 + 64
    const idx = new Int32Array(n)
    let ok = true
    for (let i = 0; i < n; i++) {
      const v = get(i)
      if (v == null) { idx[i] = -1; continue }
      let k = ix.get(v)
      if (k === undefined) { k = dict.length; dict.push(v); ix.set(v, k); if (dict.length > max) { ok = false; break } }
      idx[i] = k
    }
    if (ok) return { t: 'd', dict, a: dict.length < 32767 ? Int16Array.from(idx) : idx }
  }
  const a = new Array(n)
  for (let i = 0; i < n; i++) a[i] = get(i) ?? null
  return { t: 'v', a } // mezcla de tipos (p. ej. ids numéricos y «p123»): lista tal cual
}
function colGetter(c) {
  const a = c.a
  if (c.t === 'i') { const z = c.z ?? -2147483648; return (i) => (a[i] === z || a[i] == null ? null : a[i]) }
  if (c.t === 'f') return (i) => (a[i] == null || a[i] !== a[i] ? null : a[i])
  if (c.t === 'b') return (i) => (a[i] == null || a[i] === NUL_B ? null : a[i] === 1)
  if (c.t === 'd') { const d = c.dict; return (i) => (a[i] == null || a[i] < 0 ? null : d[a[i]]) }
  return (i) => a[i] ?? null
}
// los valores de cada jugador, sacados en una sola pasada con los nombres escritos tal cual (mucho más rápido que
// leerlos por nombre variable: con 100.000 jugadores, guardar no puede congelar la pantalla)
function extract(list) {
  const n = list.length
  const A = () => new Array(n)
  const id = A(), name = A(), short = A(), pos = A(), nat = A(), flag = A(), birth = A(), num = A(), height = A(), foot = A(), value = A(), wage = A()
  const contract = A(), ovr = A(), club = A(), age = A(), fitness = A(), morale = A(), susp = A(), yAcc = A(), clause = A(), scouted = A(), joined = A(), prevOvr = A()
  const potLo = A(), potHi = A(), ATA = A(), TEC = A(), TAC = A(), DEF = A(), CRE = A()
  const apps = A(), starts = A(), mins = A(), goals = A(), assists = A(), yel = A(), red = A(), rSum = A(), rN = A(), cs = A(), ga = A(), motm = A()
  for (let i = 0; i < n; i++) {
    const p = list[i]
    id[i] = p.id ?? null; name[i] = p.name ?? null; short[i] = p.short ?? null; pos[i] = p.pos ?? null; nat[i] = p.nat ?? null; flag[i] = p.flag ?? null
    birth[i] = p.birth ?? null; num[i] = p.num ?? null; height[i] = p.height ?? null; foot[i] = p.foot ?? null; value[i] = p.value ?? null; wage[i] = p.wage ?? null
    contract[i] = p.contract ?? null; ovr[i] = p.ovr ?? null; club[i] = p.club ?? null; age[i] = p.age ?? null; fitness[i] = p.fitness ?? null; morale[i] = p.morale ?? null
    susp[i] = p.susp ?? null; yAcc[i] = p.yAcc ?? null; clause[i] = p.clause ?? null; scouted[i] = p.scouted ?? null; joined[i] = p.joined ?? null; prevOvr[i] = p.prevOvr ?? null
    const pt = p.pot, at = p.attrs, sx = p.stats
    potLo[i] = pt?.[0] ?? p.ovr; potHi[i] = pt?.[1] ?? p.ovr
    ATA[i] = at?.ATA ?? 50; TEC[i] = at?.TEC ?? 50; TAC[i] = at?.TAC ?? 50; DEF[i] = at?.DEF ?? 50; CRE[i] = at?.CRE ?? 50
    apps[i] = sx?.apps ?? 0; starts[i] = sx?.starts ?? 0; mins[i] = sx?.mins ?? 0; goals[i] = sx?.goals ?? 0; assists[i] = sx?.assists ?? 0; yel[i] = sx?.yel ?? 0
    red[i] = sx?.red ?? 0; rSum[i] = sx?.rSum ?? 0; rN[i] = sx?.rN ?? 0; cs[i] = sx?.cs ?? 0; ga[i] = sx?.ga ?? 0; motm[i] = sx?.motm ?? 0
  }
  return {
    id, name, short, pos, nat, flag, birth, num, height, foot, value, wage, contract, ovr, club, age, fitness, morale, susp, yAcc, clause, scouted, joined, prevOvr,
    potLo, potHi, 'a.ATA': ATA, 'a.TEC': TEC, 'a.TAC': TAC, 'a.DEF': DEF, 'a.CRE': CRE,
    's.apps': apps, 's.starts': starts, 's.mins': mins, 's.goals': goals, 's.assists': assists, 's.yel': yel, 's.red': red, 's.rSum': rSum, 's.rN': rN, 's.cs': cs, 's.ga': ga, 's.motm': motm,
  }
}
export function packState(st) {
  const list = Object.values(st.players)
  const n = list.length
  const raw = extract(list)
  const cols = {}
  for (const k of Object.keys(raw)) cols[k] = packCol(raw[k])
  // campos poco habituales (lesión, último club, cedido…): aparte, solo para los jugadores que los tienen
  const extra = {}
  for (const p of list) {
    let ex = null
    for (const k in p) {
      if (KNOWN.has(k)) continue
      const v = p[k]
      if (v == null) continue
      ex = ex || {}
      ex[k] = v
    }
    if (ex) extra[p.id] = ex
  }
  const { players, ...rest } = st
  void players
  return { ...rest, packed: { v: 2, n, pf: PF, sf: SF, af: AF, cols, extra } }
}
export function unpackState(obj) {
  if (!obj || !obj.packed) return obj
  const { packed, ...rest } = obj
  const { pf, sf, af, extra } = packed
  const players = {}
  if (packed.v === 2) {
    const n = packed.n
    const g = Object.fromEntries(Object.entries(packed.cols).map(([k, c]) => [k, colGetter(c)]))
    for (let i = 0; i < n; i++) {
      const p = {}
      for (const k of pf) p[k] = g[k] ? g[k](i) : null
      p.pot = [g.potLo(i), g.potHi(i)]
      p.attrs = {}
      for (const k of af) p.attrs[k] = g['a.' + k] ? g['a.' + k](i) : 50
      p.stats = {}
      for (const k of sf) p.stats[k] = g['s.' + k] ? g['s.' + k](i) : 0
      const ex = extra[p.id]
      if (ex) Object.assign(p, ex)
      if (p.injury === undefined) p.injury = null
      players[p.id] = p
    }
    return { ...rest, players }
  }
  // v1 (partidas guardadas hasta noviembre de 2026): una fila por jugador
  const { rows } = packed
  const n = pf.length
  for (const row of rows) {
    const p = {}
    for (let i = 0; i < n; i++) p[pf[i]] = row[i]
    p.pot = [row[n], row[n + 1]]
    p.attrs = {}
    for (let i = 0; i < af.length; i++) p.attrs[af[i]] = row[n + 2 + i]
    p.stats = {}
    for (let i = 0; i < sf.length; i++) p.stats[sf[i]] = row[n + 2 + af.length + i]
    const ex = extra[p.id]
    if (ex) Object.assign(p, ex)
    if (p.injury === undefined) p.injury = null
    players[p.id] = p
  }
  return { ...rest, players }
}
