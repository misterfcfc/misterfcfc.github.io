import { tr } from '../lib/interfaceTranslations'
import { RedCards } from '../components/RedCards'
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import { Crest, Button, cx, PauseIcon, PlayIcon, FastIcon, SkipIcon, BallIcon, CardIcon, SubIcon, CrossIcon, XIcon, PosBadge, RatingBadge, FitnessBar, Segmented } from '../components/ui'
import { tick, startSecondHalf, skipToHalfTime, simulateToEnd, displayMinute, eventMinuteLabel, liveStats, doSub, setTactics, subsInfo, canSub, mvpOf, resolveVarNow, autoInjurySub } from '../game/engine'
import { Stopwatch, EventTimeline, timelineRows, ShotCast, VarCheck, Reactions, CommentaryBubble, buildUpLine, isBigChance } from '../components/MatchCast'
import { crowd, onCrowdStatus, unlockCrowd } from '../components/crowd'
import { FORMATIONS, FORMATION_KEYS, MENTALITIES, STYLES, PRESSING, DEFLINES, compatOf, slotPenalty, compatLevel } from '../game/constants'
import { fmtInt, matchRatingClass, spanText } from '../game/utils'
import { getItem, setItem } from '../lib/storage'
import { CompLogo } from '../components/CompLogo'
import { fxById } from '../game/world/comps'

const BASE_MS = 620

function EventIcon({ type }) {
  switch (type) {
    case 'goal': return <BallIcon className="w-4 h-4 text-accent-green" />
    case 'yellow': return <CardIcon color="#f59e0b" />
    case 'red': case 'second_yellow': return <CardIcon color="#ef4444" />
    case 'sub': return <SubIcon />
    case 'injury': return <CrossIcon />
    case 'penalty_missed': return <BallIcon className="w-4 h-4 text-accent-red" />
    case 'penalty_awarded': return <span className="text-[9px] font-black text-purple-400">PEN</span>
    case 'var': case 'var_check': return <span className="px-[3px] rounded-[3px] bg-sky-400 text-[8px] leading-[12px] font-black text-[#082f49]">VAR</span>
    case 'save': return <svg className="w-4 h-4 text-sky-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 11V6a1.5 1.5 0 0 1 3 0v4m0-5V4a1.5 1.5 0 0 1 3 0v6m0-5a1.5 1.5 0 0 1 3 0v6m0-3a1.5 1.5 0 0 1 3 0v5a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L3.5 14a1.5 1.5 0 0 1 2.5-1.6L7 14" /></svg>
    case 'kickoff': case 'half_time': case 'full_time': case 'second_half': return <span className="w-2 h-2 rounded-full bg-text-muted inline-block" />
    default: return <span className="w-1.5 h-1.5 rounded-full bg-surface-600 inline-block" />
  }
}

// prioridad de los comentarios: de cada minuto se narra lo más importante
const NARRATE = ['goal', 'var', 'var_check', 'penalty_awarded', 'red', 'second_yellow', 'penalty_missed', 'chance', 'save', 'yellow', 'injury', 'sub', 'off', 'blocked', 'tactic', 'corner', 'foul', 'offside', 'flow', 'kickoff', 'second_half', 'half_time', 'full_time', 'extra_start', 'extra_half', 'shootout_start', 'shootout_kick', 'stoppage']
const URGENT = new Set(['goal', 'var', 'var_check', 'penalty_awarded', 'red', 'second_yellow', 'penalty_missed', 'kickoff', 'half_time', 'full_time', 'second_half', 'extra_start', 'extra_half', 'shootout_start', 'shootout_kick'])
const NO_MINUTE = new Set(['kickoff', 'half_time', 'full_time', 'second_half', 'extra_start', 'extra_half', 'shootout_start', 'shootout_kick', 'stoppage'])
const SpeakerIcon = ({ on }) => on
  ? <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" /></svg>
  : <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9l5 6M22 9l-5 6" /></svg>
const StatsIcon = () => <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="M5 20V11M12 20V4M19 20v-6" /></svg>
const TacticIcon = () => <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16M3 12h3M18 12h3" /><circle cx="12" cy="12" r="2.5" /></svg>

export default function LiveMatch() {
  const { live, state, finishLive } = useGame()
  const m = live.m
  const [, setVer] = useState(0)
  const bump = useCallback(() => setVer((v) => v + 1), [])
  const [speed, setSpeed] = useState(() => Number(getItem('misterfc:speed') || 1))
  const [paused, setPaused] = useState(false)
  const [panel, setPanel] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [skipOpen, setSkipOpen] = useState(false)
  const [commentary, setCommentary] = useState(() => getItem('misterfc:commentary') !== 'false')
  const [anim, setAnim] = useState(() => getItem('misterfc:anim') !== 'false')
  const [crowdOn, setCrowdOn] = useState(() => getItem('misterfc:crowd') !== 'false')
  // «Cambios automáticos»: el ayudante hace las sustituciones (cansancio, lesiones, ir a por el partido); la táctica sigue
  // siendo tuya. Se recuerda para los próximos partidos.
  const [autoSubs, setAutoSubs] = useState(() => getItem('misterfc:autosubs') === 'true')
  const [flash, setFlash] = useState(null)
  const holdUntil = useRef(0)
  // jugadas en cola (el balón hacia la red y las revisiones del VAR) y goles que aún no han «entrado»
  const [active, setActive] = useState(null)
  const activeRef = useRef(null)
  const queue = useRef([])
  const hidden = useRef({ home: 0, away: 0 })
  const [revealed, setRevealed] = useState(false)
  const [pop, setPop] = useState(0)
  const [react, setReact] = useState(null)
  const lineKey = useRef(1)
  const lineAt = useRef(0)
  const [line, setLine] = useState(() => ({ key: 1, text: `¡Bienvenidos a ${m.venue}! ${m.sides.home.name} contra ${m.sides.away.name}. Todo listo para que empiece el partido.`, tone: 'normal' }))
  const [lineOn, setLineOn] = useState(true)
  const user = m.userSide
  const opp = user === 'home' ? 'away' : 'home'
  const H = state.clubs[m.sides.home.clubId], A = state.clubs[m.sides.away.clubId]
  // competición del partido: su logo en el marcador (y sus colores en toda la pantalla, ThemeController)
  const matchComp = state.comps[fxById(state, live.fixtureId)?.comp] || null
  const kits = useMemo(() => ({ home: H.kit, away: A.kit }), [H, A])

  const running = !paused && !panel && !m.finished && m.phase !== 'half_time' && !(m.pendingInjury && m.pendingInjury.side === user)

  const toneOf = useCallback((e) => (e.type === 'goal' ? (e.side === user ? 'goal' : 'bad')
    : e.type === 'var' ? (e.decision === 'annulled' ? (e.side === user ? 'bad' : 'goal') : e.reason === 'penalty' ? 'chance' : (e.side === user ? 'goal' : 'bad'))
      : e.type === 'var_check' ? 'var' : ['chance', 'save', 'penalty_awarded', 'penalty_missed', 'off'].includes(e.type) ? 'chance' : ['red', 'second_yellow'].includes(e.type) ? 'bad' : 'normal'), [user])
  // cada frase se deja leer un momento: las de relleno no pisan a la anterior; las importantes, sí
  const narrate = useCallback((e, text, tone, urgent) => {
    if (!text) return
    const now = Date.now()
    if (!urgent && now - lineAt.current < 1700 / Math.sqrt(speed)) return
    lineAt.current = now
    setLine({ key: ++lineKey.current, text, tone, minute: e && !NO_MINUTE.has(e.type) ? eventMinuteLabel(e) : null })
    setLineOn(true)
  }, [speed])
  // el bocadillo se esconde si pasa un rato sin frases nuevas (con el partido parado se queda)
  useEffect(() => {
    if (!lineOn || !running) return
    const id = setTimeout(() => setLineOn(false), Math.max(2600, (line.text || '').length * 50) / Math.sqrt(speed))
    return () => clearTimeout(id)
  }, [line, lineOn, running, speed])

  // «¡GOL!», «¡NOOO!» o «¡SÍÍÍ!» flotando por la pantalla
  const reactTimer = useRef(null)
  const fire = useCallback((kind, seed) => {
    setReact({ kind, seed })
    clearTimeout(reactTimer.current)
    reactTimer.current = setTimeout(() => setReact(null), 2700)
  }, [])
  useEffect(() => () => clearTimeout(reactTimer.current), [])

  // siguiente jugada de la cola
  const next = useCallback(() => {
    const it = queue.current.shift() || null
    activeRef.current = it
    setActive(it)
    setRevealed(it?.kind === 'var')
    if (it?.kind === 'chance') { crowd.chance(it.ev.side === 'home'); narrate(it.ev, buildUpLine(it.ev, m), 'chance', true) }
    if (it?.kind === 'var') narrate(it.check, it.check.text, 'var', true)
  }, [m, narrate])

  // eventos nuevos de cada minuto → cola de jugadas y comentarios
  const processFresh = useCallback((fresh) => {
    if (fresh.some((e) => e.type === 'kickoff')) crowd.kickoff()
    if (anim) {
      for (const e of fresh) {
        if (isBigChance(e)) { queue.current.push({ kind: 'chance', ev: e, id: e.id }); if (e.type === 'goal') hidden.current[e.side]++ }
        else if (e.type === 'var_check') queue.current.push({ kind: 'var', check: e, id: e.id })
      }
    } else {
      for (const e of fresh) {
        if (e.type === 'goal') crowd.goal(e.side === 'home')
        else if (isBigChance(e)) { if (e.side === 'home') crowd.miss(true); else crowd.chance(false) }
        else if (e.type === 'var' && e.decision === 'annulled') crowd.annulled(e.side === 'home')
      }
      const goal = fresh.find((e) => e.type === 'goal')
      if (goal) {
        setFlash({ side: goal.side, name: m.players[goal.pid]?.name, id: goal.id })
        holdUntil.current = Date.now() + 1700 / Math.sqrt(speed)
        setTimeout(() => setFlash(null), 1900)
      }
    }
    if (queue.current.length) { if (!activeRef.current) next(); return }
    const cands = fresh.filter((e) => e.text && !(anim && (isBigChance(e) || e.type === 'var_check')))
    const best = NARRATE.map((t) => cands.find((e) => e.type === t)).find(Boolean)
    if (best) narrate(best, best.text, toneOf(best), URGENT.has(best.type))
  }, [m, anim, speed, next, narrate, toneOf])

  useEffect(() => {
    if (!running) return
    const delay = m.phase === 'pre_match' ? 2200 : BASE_MS / speed
    const id = setInterval(() => {
      if (activeRef.current || queue.current.length || Date.now() < holdUntil.current) return
      const before = m.events.length
      tick(m)
      processFresh(m.events.slice(before))
      if (m.pendingInjury && m.pendingInjury.side === user) setPanel('subs')
      bump()
    }, delay)
    return () => clearInterval(id)
  }, [running, speed, m, m.phase, bump, user, processFresh])

  // avisos de la jugada (cada uno una sola vez, también al saltarla)
  const onShotOutcome = useCallback((fromAnim = false) => {
    const it = activeRef.current
    if (!it || it.outcomeDone) return
    it.outcomeDone = true
    // con la animación, la jugada entra en la línea de tiempo al acabar (justo al llegar el balón, recolocar toda la lista
    // costaba un tirón en el momento del gol); al saltarla, en el acto
    if (!fromAnim) setRevealed(true)
    if (it.kind === 'chance' && it.ev.type !== 'goal') crowd.miss(it.ev.side === 'home')
    narrate(it.ev, it.ev.text, toneOf(it.ev), true)
  }, [narrate, toneOf])
  const onShotNet = useCallback(() => {
    const it = activeRef.current
    if (!it || it.netDone) return
    it.netDone = true
    crowd.goal(it.ev.side === 'home')
    hidden.current[it.ev.side] = Math.max(0, hidden.current[it.ev.side] - 1)
    setPop((p) => p + 1)
    fire(it.ev.side === user ? 'goal' : 'no', it.ev.id)
    bump()
  }, [bump, fire, user])
  // durante la animación, lo que cambia en la pantalla al llegar el balón (línea de tiempo, marcador, «¡GOL!» flotando)
  // se dibuja sin interrumpir la animación (transición de React); la grada suena en el acto igualmente
  const onShotOutcomeAnim = useCallback(() => startTransition(() => onShotOutcome(true)), [onShotOutcome])
  const onShotNetAnim = useCallback(() => startTransition(() => onShotNet()), [onShotNet])
  const onVarDecide = useCallback(() => {
    const it = activeRef.current
    if (!it || it.decided) return
    it.decided = true
    resolveVarNow(m)
    const d = m.events.find((e) => e.type === 'var' && e.id > it.check.id && e.side === it.check.side)
    if (d) {
      narrate(d, d.text, toneOf(d), true)
      if (d.decision === 'annulled') { fire(d.side === user ? 'no' : 'yes', d.id); crowd.annulled(d.side === 'home') }
    }
    bump()
  }, [m, narrate, toneOf, bump, fire, user])
  const clearCast = () => {
    queue.current = []
    hidden.current = { home: 0, away: 0 }
    activeRef.current = null
    setActive(null)
  }
  // «Saltar»: la jugada termina al instante (el gol sube al marcador y el VAR decide)
  const skipActive = useCallback(() => {
    const it = activeRef.current
    if (!it) return
    if (it.kind === 'chance') { onShotOutcome(); if (it.ev.type === 'goal') onShotNet() } else onVarDecide()
    next()
  }, [onShotOutcome, onShotNet, onVarDecide, next])
  useEffect(() => {
    if (!active) return
    const onKey = (e) => { if (e.key === 'Escape' || e.key === ' ') { e.preventDefault(); skipActive() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, skipActive])
  const toggleCrowd = (v = !crowdOn) => { setCrowdOn(v); setItem('misterfc:crowd', String(v)); crowd.enable(v); if (v) crowd.start() }
  const toggleAnim = (v) => { setAnim(v); setItem('misterfc:anim', String(v)); if (!v) clearCast() }
  const toggleAutoSubs = (v) => {
    setAutoSubs(v); setItem('misterfc:autosubs', String(v))
    if (m.sides[user]) m.sides[user].autoSubs = v
    // si había un lesionado esperando el cambio, el ayudante lo resuelve en el acto
    if (v && m.pendingInjury && m.pendingInjury.side === user) { autoInjurySub(m, user); setPanel(null) }
    bump()
  }

  // lo que aún no ha salido en la jugada no aparece en el marcador ni en la línea de tiempo
  const cut = Math.min(...[active && !revealed ? active.id : Infinity, ...queue.current.map((x) => x.id)])
  const ds = { home: m.score.home - hidden.current.home, away: m.score.away - hidden.current.away }
  const varDecision = active?.kind === 'var' ? m.events.find((e) => e.type === 'var' && e.id > active.check.id && e.side === active.check.side) : null
  const shown = m.events.filter((e) => e.id < cut)
  const rows = timelineRows(shown)
  const busy = !!active || queue.current.length > 0
  const ended = m.finished && !busy
  // el navegador no deja sonar nada hasta que se toca la pantalla: si el audio sigue bloqueado, aviso para tocar
  const [soundLocked, setSoundLocked] = useState(false)
  const soundChip = crowdOn && soundLocked && !active && !ended

  // sonido de la afición: ambiente desde que se abre el directo, en pausa con el partido y fuera al salir
  useEffect(() => { crowd.enable(crowdOn); crowd.start(); return () => crowd.stop() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // las letras en cursiva de «¡GOL!», «¡PARADA!»… se cargan al empezar el partido (si no, se cargaban en el momento del
  // primer gol y la jugada daba un tirón justo ahí)
  useEffect(() => {
    try { for (const f of ['italic 900 48px "Barlow Condensed"', 'italic 800 48px "Barlow Condensed"', '800 48px "Barlow Condensed"']) document.fonts?.load(f, '¡GOL! ¡PARADA! ¡NOOO! ¡SÍÍÍ! FUERA PALO') } catch { /* sin API de fuentes */ }
  }, [])
  useEffect(() => { if (m.sides[user]) m.sides[user].autoSubs = autoSubs }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { crowd.hold(paused) }, [paused])
  useEffect(() => {
    let t = null
    const off = onCrowdStatus((s) => { clearTimeout(t); if (s === 'locked') t = setTimeout(() => setSoundLocked(true), 1100); else setSoundLocked(false) })
    return () => { clearTimeout(t); off() }
  }, [])
  const crowdPhase = useRef(null)
  useEffect(() => {
    const ph = ended ? 'end' : m.phase === 'half_time' ? (busy ? null : 'half') : m.phase === 'pre_match' ? null : 'play'
    if (!ph || ph === crowdPhase.current) return
    crowdPhase.current = ph
    if (ph === 'end') crowd.fullTime(m.shootout ? (m.shootout.score[0] > m.shootout.score[1] ? 'win' : 'loss') : m.score.home > m.score.away ? 'win' : m.score.home === m.score.away ? 'draw' : 'loss')
    else crowd.phase(ph)
  })

  const st = liveStats(m)
  const feed = (commentary ? shown : shown.filter((e) => e.important || ['kickoff', 'half_time', 'full_time', 'second_half', 'var'].includes(e.type))).slice().reverse()
  const mvp = m.finished ? mvpOf(m) : null
  const userGoals = m.score[user], oppGoals = m.score[opp]
  const ps = m.shootout?.score
  const result = ps && m.finished ? (ps[user === 'home' ? 0 : 1] > ps[user === 'home' ? 1 : 0] ? 'win' : 'loss') : userGoals > oppGoals ? 'win' : userGoals === oppGoals ? 'draw' : 'loss'

  const others = useMemo(() => Object.entries(live.others).map(([fid, res]) => ({ fid, res })), [live.others])
  const otherVisible = (e) => m.phase !== 'pre_match' && (m.finished || (e.phase === 'first_half' && (m.phase !== 'first_half' || e.minute <= m.minute)) || (e.phase === 'second_half' && m.phase === 'second_half' && e.minute <= m.minute))
  const otherReds = (res, side) => res.events.filter((e) => e.side === side && (e.type === 'red' || e.type === 'second_yellow') && otherVisible(e)).map((e) => [side === 'home' ? 0 : 1, e.pid, e.type === 'red' ? 'R' : 'YR', e.minute])
  const otherScore = (res) => {
    let hs = 0, as = 0
    for (const e of res.events) {
      if (e.type !== 'goal') continue
      const visible = otherVisible(e)
      if (visible) { if (e.side === 'home') hs++; else as++ }
    }
    return [hs, as]
  }

  const cycleSpeed = () => { const s = speed === 1 ? 2 : speed === 2 ? 4 : 1; setSpeed(s); setItem('misterfc:speed', String(s)) }
  const lastLine = () => { const e = [...m.events].reverse().find((x) => x.text && x.type !== 'flow'); if (e) narrate(e, e.text, toneOf(e), true) }
  const skipHT = () => { setSkipOpen(false); clearCast(); skipToHalfTime(m); lastLine(); bump(); if (m.pendingInjury && m.pendingInjury.side === user) setPanel('subs') }
  const skipEnd = () => { setSkipOpen(false); clearCast(); simulateToEnd(m, { autoUser: true }); lastLine(); bump() }
  const startSecond = () => { const before = m.events.length; startSecondHalf(m); processFresh(m.events.slice(before)); bump() }

  const watch = m.phase === 'pre_match' ? "0'" : m.phase === 'half_time' ? 'DESC' : m.phase === 'full_time' ? 'FIN' : `${displayMinute(m)}'`
  const compLabel = m.compLabel || `Jornada ${m.md}`
  const tagOf = (side) => (side === user ? state.manager?.name || 'Míster' : m.sides[side].formation)

  const statsPanel = (
    <div className="px-4 sm:px-6 py-5 space-y-3.5">
      {[
        ['Posesión', st.home.possession, st.away.possession, '%'],
        ['xG', st.home.xg.toFixed(2), st.away.xg.toFixed(2)],
        ['Tiros', st.home.shots, st.away.shots], ['A puerta', st.home.onTarget, st.away.onTarget],
        ['Córners', st.home.corners, st.away.corners], ['Faltas', st.home.fouls, st.away.fouls],
        ['Fueras de juego', st.home.offsides, st.away.offsides], ['Paradas', st.home.saves, st.away.saves],
        ['Tarjetas', st.home.yellows + st.home.reds, st.away.yellows + st.away.reds],
      ].map(([l, a, b, suf]) => {
        const na = Number(a), nb = Number(b)
        const tot = na + nb || 1
        return (
          <div key={l}>
            <div className="flex items-center justify-between text-sm mb-1"><span className="font-heading font-bold text-text-primary tabular-nums">{a}{suf || ''}</span><span className="text-xs text-text-muted">{tr(l)}</span><span className="font-heading font-bold text-text-primary tabular-nums">{b}{suf || ''}</span></div>
            <div className="flex gap-1 h-1.5"><div className="flex-1 bg-surface-700 rounded-full overflow-hidden flex justify-end"><div className="h-full bg-accent rounded-full" style={{ width: (na / tot) * 100 + '%' }} /></div><div className="flex-1 bg-surface-700 rounded-full overflow-hidden"><div className="h-full bg-accent-red rounded-full" style={{ width: (nb / tot) * 100 + '%' }} /></div></div>
          </div>
        )
      })}
    </div>
  )
  const lineupsPanel = (
    <div className="px-4 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-2 gap-5">
      {['home', 'away'].map((side) => {
        const s = m.sides[side]
        const ids = [...s.onPitch.map((x) => x.pid), ...s.sentOff, ...s.subs.map((x) => x.out)]
        const roleOf = (pid) => s.onPitch.find((x) => x.pid === pid)?.role
        return (
          <div key={side}>
            <div className="flex items-center gap-2 mb-2"><Crest id={s.clubId} className="w-5 h-5" /><span className="font-heading font-bold text-text-primary">{s.name}</span><span className="text-xs text-text-muted ml-auto">{s.formation}</span></div>
            <ul className="space-y-1">
              {ids.map((pid) => {
                const p = m.players[pid]
                const out = s.subs.find((x) => x.out === pid)
                const inn = s.subs.find((x) => x.in === pid)
                const off = s.sentOff.includes(pid)
                const r = s.ratings[pid]
                return (
                  <li key={pid} className={cx('flex items-center gap-2 px-2 py-1 rounded-md', (out || off) && 'opacity-50')}>
                    <span className="w-5 text-right text-[11px] text-text-muted tabular-nums">{p.num}</span>
                    <PosBadge pos={roleOf(pid) || p.pos} size="sm" />
                    <span className="text-sm text-text-body flex-1 min-w-0 leading-tight [overflow-wrap:anywhere]">{p.name}{inn && <span className="text-[10px] text-accent-green ml-1">↑{inn.minute}'</span>}{out && <span className="text-[10px] text-accent-red ml-1">↓{out.minute}'</span>}{off && <span className="text-[10px] text-accent-red ml-1">{tr('Expulsado')}</span>}{s.yellows[pid] && !off ? <span className="inline-block w-2 h-3 rounded-[1px] bg-accent-gold ml-1 align-middle" /> : null}</span>
                    {side === user && !m.finished && !out && !off && <FitnessBar value={s.fitness[pid]} />}
                    {m.finished && r && <span className={cx('text-[11px] font-heading font-bold rounded px-1.5 py-0.5 tabular-nums', matchRatingClass(r))}>{r.toFixed(1)}</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </div>
  )
  const feedPanel = (
    <div className="px-2 sm:px-4 py-3">
      <label className="flex items-center justify-end gap-1.5 cursor-pointer select-none px-2 pb-2">
        <input type="checkbox" checked={commentary} onChange={(e) => { setCommentary(e.target.checked); setItem('misterfc:commentary', String(e.target.checked)) }} className="w-3.5 h-3.5 accent-accent" />
        <span className="text-[11px] text-text-muted">{tr('Todos los comentarios')}</span>
      </label>
      <div className="space-y-1">
        {m.phase === 'pre_match' && <div className="py-10 text-center text-sm text-text-muted">{tr('El partido está a punto de comenzar…')}</div>}
        {m.finished && m.summary && <div className="px-3 py-3 flex gap-2 items-baseline"><span className="font-heading font-bold text-xs text-text-muted w-10 text-right shrink-0">90'</span><span className="text-sm text-text-secondary italic">{m.summary}</span></div>}
        {feed.map((e) => {
          const isGoal = e.type === 'goal'
          return (
            <div key={e.id} className={cx('flex gap-2 items-start px-3 py-2 rounded-lg border-l-2', isGoal ? (e.side === user ? 'bg-accent-green/10 border-l-accent-green' : 'bg-surface-700/60 border-l-accent-red') : e.important ? 'bg-surface-700/40 border-l-transparent' : 'border-l-transparent')}>
              <span className="font-heading font-bold text-xs text-text-muted w-10 text-right shrink-0 tabular-nums pt-0.5">{NO_MINUTE.has(e.type) ? '' : eventMinuteLabel(e)}</span>
              <span className="w-5 flex justify-center pt-0.5 shrink-0"><EventIcon type={e.type} /></span>
              {e.side && <Crest id={m.sides[e.side].clubId} className="w-4 h-4 mt-0.5" />}
              <span className={cx('text-sm leading-relaxed', isGoal ? 'font-bold text-text-primary' : e.important ? 'text-text-body' : 'text-text-secondary')}>
                <span className={e.annulled ? 'line-through opacity-60' : undefined}>{e.text}</span>{isGoal && !e.annulled && <span className="ml-2 font-heading text-text-muted">({e.score[0]}-{e.score[1]})</span>}{e.annulled && <span className="ml-2 text-[11px] font-bold text-accent-red">{tr('ANULADO')}</span>}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
  const resultsPanel = (
    <div className="px-4 sm:px-6 py-4 space-y-1.5">
      {others.length === 0 && <div className="py-10 text-center text-sm text-text-muted">{tr('No hay más partidos a la vez que este.')}</div>}
      {others.map(({ fid, res }) => {
        const f = state.fixtures.find((x) => String(x.id) === String(fid))
        const [hs, as] = otherScore(res)
        return (
          <div key={fid} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-2 rounded-lg bg-surface-700/50">
            <span className="flex items-center justify-end gap-2 min-w-0 text-sm text-text-body"><span className="truncate">{state.clubs[f.h].name}</span><RedCards cards={otherReds(res, 'home')} players={state.players} team={state.clubs[f.h].name} /><Crest id={f.h} className="w-5 h-5" /></span>
            <span className="px-2 py-0.5 rounded-md bg-surface-700 font-heading font-bold text-text-primary tabular-nums text-sm min-w-12 text-center">{m.phase === 'pre_match' ? '-' : `${hs} - ${as}`}</span>
            <span className="flex items-center gap-2 min-w-0 text-sm text-text-body"><Crest id={f.a} className="w-5 h-5" /><RedCards cards={otherReds(res, 'away')} players={state.players} team={state.clubs[f.a].name} /><span className="truncate">{state.clubs[f.a].name}</span></span>
          </div>
        )
      })}
    </div>
  )

  const teamBlock = (side) => {
    const c = side === 'home' ? H : A
    const right = side === 'away'
    return (
      <div className={cx('flex min-w-0 items-center gap-1.5 sm:gap-3 flex-col', right ? 'sm:flex-row-reverse' : 'sm:flex-row')}>
        <Crest id={c.id} className="w-10 h-10 sm:w-14 sm:h-14 shrink-0 drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]" />
        <div className={cx('min-w-0 max-w-full text-center', right ? 'sm:text-right' : 'sm:text-left')}>
          <div className="font-osm font-bold uppercase leading-[0.95] text-text-primary text-[14px] max-[339px]:text-[12.5px] sm:text-[24px] lg:text-[28px] line-clamp-3 sm:line-clamp-1 break-words">{c.name}</div>
          <div className={cx('mt-1 hidden sm:flex items-center gap-1.5 text-[12px] font-semibold text-text-muted min-w-0', right && 'justify-end')}>
            {side === user && <span className="shrink-0 rounded bg-accent px-1.5 py-[1px] text-[10px] font-extrabold uppercase tracking-wide text-on-accent">{tr('Tú')}</span>}
            <span className="truncate">{tagOf(side)}</span>
          </div>
        </div>
      </div>
    )
  }
  // en pantallas estrechas (menos de 360 px: iPhone SE, Galaxy Fold cerrado…) los botones son algo más pequeños y caben todos
  const ctrl = 'shrink-0 inline-flex items-center justify-center gap-1.5 h-11 rounded-xl font-osm text-[16px] font-bold uppercase tracking-wide max-[359px]:tracking-normal transition active:scale-95'
  return (
    <div className="osm-stage fixed inset-0 overflow-hidden select-none">
      <section className="relative z-10 flex flex-col h-full" aria-label="Retransmisión">
        {/* Marcador */}
        <header className="relative z-20 mx-auto w-full max-w-[1120px] px-2 sm:px-4 pt-[max(8px,var(--top-inset))]">
          <div className="osm-panel relative rounded-[14px] rounded-b-[22px]">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4 px-2.5 sm:px-6 pt-2.5 pb-3 sm:py-3">
              {teamBlock('home')}
              <div className="flex flex-col items-center px-1">
                <div className="max-w-[46vw] sm:max-w-[360px] flex items-center justify-center gap-1.5 text-center leading-tight text-[11px] font-bold uppercase tracking-[0.08em] text-text-secondary" data-testid="live-comp">
                  {matchComp && matchComp.kind !== 'friendly' && <CompLogo comp={matchComp} className="w-[22px] h-[22px] sm:w-7 sm:h-7" />}
                  <span className="min-w-0">{compLabel}</span>
                </div>
                <div key={pop} data-testid="score" className={cx('font-osm font-bold leading-none tabular-nums text-text-primary text-[40px] sm:text-[60px]', pop > 0 && 'animate-goal-pop')}>{ds.home}<span className="mx-1.5 sm:mx-3 text-text-muted">-</span>{ds.away}</div>
                {m.shootout && <div className="mt-0.5 text-[11px] font-bold text-accent-gold" data-testid="marcador-penaltis">Penaltis {m.shootout.score[0]} - {m.shootout.score[1]}</div>}
                {m.koNote && !m.shootout && <div className="mt-0.5 max-w-[46vw] truncate text-[10px] sm:text-[11px] font-semibold text-accent-gold">{m.koNote}</div>}
              </div>
              {teamBlock('away')}
            </div>
            {/* cronómetro colgando del marcador */}
            {/* centrado con flex (no con translate -50 %, que dejaba el cronómetro en medio píxel y se veía borroso) */}
            <div className="absolute inset-x-0 top-full -mt-px flex justify-center pointer-events-none">
              <div className="osm-panel !border-t-0 rounded-b-[20px] px-2.5 pb-1.5 pt-0.5 sm:px-3">
                <Stopwatch label={watch} live={running && m.phase !== 'pre_match'} />
              </div>
            </div>
          </div>
        </header>

        {/* Línea de tiempo con los eventos y, encima, las jugadas */}
        <div className="relative z-10 flex-1 min-h-0 mx-auto w-full max-w-[1120px] mt-9 sm:mt-11">
          <EventTimeline rows={rows} m={m} kits={kits} />

          {m.phase === 'pre_match' && (
            <div className="absolute inset-0 flex items-center justify-center px-4 pb-24">
              <div className="osm-panel osm-pop w-full max-w-[520px] rounded-[26px] px-5 py-5 text-center">
                {matchComp && matchComp.kind !== 'friendly' && <CompLogo comp={matchComp} className="mx-auto mb-2 w-12 h-12 sm:w-14 sm:h-14" />}
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-text-muted truncate">{compLabel}</div>
                <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                  {[H, null, A].map((c) => c ? (
                    <div key={c.id} className="flex flex-col items-center gap-2 min-w-0">
                      <Crest id={c.id} className="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-[0_8px_16px_rgba(0,0,0,0.5)]" />
                      <span className="max-w-full truncate font-osm text-[17px] sm:text-[20px] font-bold uppercase text-text-primary">{c.name}</span>
                    </div>
                  ) : <span key="vs" className="osm-gol text-[48px] sm:text-[60px]">VS</span>)}
                </div>
                <div className="mt-3 text-[12px] text-text-secondary">{m.venue}{m.attendance ? ` · ${fmtInt(m.attendance)} espectadores` : ''}</div>
              </div>
            </div>
          )}

          {active?.kind === 'chance' && <div className="absolute inset-0 z-10"><ShotCast key={active.id} ev={active.ev} m={m} kit={kits[active.ev.side]} speed={speed} onOutcome={onShotOutcomeAnim} onNet={onShotNetAnim} onDone={next} /></div>}
          {active?.kind === 'var' && <div className="absolute inset-0 z-10"><VarCheck key={active.id} check={active.check} decision={varDecision} m={m} speed={speed} onDecide={onVarDecide} onDone={next} /></div>}
          {active && (
            <>
              <button type="button" aria-label="Saltar la jugada" onClick={skipActive} className="absolute inset-0 z-[11] cursor-pointer" />
              <button type="button" onClick={skipActive} className="absolute right-3 top-2 z-[12] inline-flex items-center gap-1 rounded-full bg-surface-800/95 hover:bg-surface-700 border border-border-strong px-3 py-1.5 font-osm text-[14px] font-bold uppercase tracking-wide text-text-primary">
                Saltar jugada<FastIcon className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {flash && !anim && (
            <div className="absolute inset-x-0 top-[22%] z-10 flex flex-col items-center pointer-events-none">
              <span className="osm-gol osm-pop text-[86px] sm:text-[140px]">{tr('¡GOL!')}</span>
              <span className="osm-pop mt-1 mx-4 max-w-[calc(100%-32px)] text-center rounded-full osm-panel px-4 py-1 font-osm text-[20px] font-bold uppercase leading-tight text-text-primary [overflow-wrap:anywhere]">{flash.name}</span>
            </div>
          )}

          {/* comentarios */}
          {((lineOn && line?.text) || soundChip) && !ended && (
            <div className="absolute left-2 right-2 sm:left-4 sm:right-auto bottom-2 sm:bottom-3 z-20 sm:max-w-[560px] pointer-events-none">
              {/* el navegador aún no deja sonar la grada: un toque en cualquier sitio la activa (este aviso lo recuerda) */}
              {soundChip && (
                <div className="mb-2 flex justify-center">
                  <button type="button" data-testid="sound-chip" onClick={() => unlockCrowd()} className="pointer-events-auto inline-flex items-center gap-2 whitespace-nowrap rounded-full osm-panel !border-accent/70 px-3.5 py-1.5 text-[12.5px] font-bold text-text-primary shadow-[0_10px_24px_-10px_rgba(0,0,0,0.8)] osm-bubble-in">
                    <span className="text-accent animate-pulse"><SpeakerIcon on={false} /></span>Toca para activar el sonido
                  </button>
                </div>
              )}
              {lineOn && line?.text && <CommentaryBubble line={line} quiet={!!active} />}
            </div>
          )}

          {/* final del partido */}
          {ended && (
            <div className="absolute inset-x-0 bottom-[max(10px,env(safe-area-inset-bottom))] z-20 flex justify-center px-3">
              <div className="osm-panel osm-bubble-in w-full max-w-[560px] rounded-[24px] p-4 sm:p-5 text-center">
                <div className={cx('font-osm text-[36px] sm:text-[44px] font-extrabold italic uppercase leading-none', result === 'win' ? 'text-accent-green' : result === 'draw' ? 'text-text-primary' : 'text-accent-red')}>{tr(result === 'win' ? 'Victoria' : result === 'draw' ? 'Empate' : 'Derrota')}</div>
                {m.shootout && <p className="mt-1 text-sm font-semibold text-accent-gold">{tr('Penaltis')}: {m.shootout.score[0]} - {m.shootout.score[1]}</p>}
                {m.summary && <p className="mt-2 text-[13px] sm:text-sm text-text-body leading-snug">{m.summary}</p>}
                {mvp && <p className="mt-1 text-xs text-text-muted">MVP: <b className="text-text-primary">{m.players[mvp.pid]?.name}</b> ({mvp.r.toFixed(1)})</p>}
                <div className="mt-4 flex justify-center gap-2">
                  <button type="button" onClick={() => setSheet('stats')} className={cx(ctrl, 'px-4 bg-surface-700 hover:bg-surface-600 border border-border-strong text-text-primary')}><StatsIcon />{tr('Datos')}</button>
                  <Button size="lg" onClick={finishLive}>{tr('Continuar')}</Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Controles: saltar · pausa y velocidad · táctica y datos */}
        {/* al terminar no hay controles: sin esta barra (antes quedaba vacía) la línea de tiempo llega hasta abajo, sin una
            franja oscura que la cortaba */}
        {!m.finished && <nav className="relative z-20 mx-auto w-full max-w-[1120px] px-2 max-[299px]:px-1.5 sm:px-4 pt-2 pb-[max(10px,env(safe-area-inset-bottom))]" aria-label="Controles del partido">
          {m.phase === 'half_time' && busy ? <div className="h-11" /> : m.phase === 'half_time' ? (
            <div className="flex items-center justify-between gap-2 max-[359px]:gap-1.5 max-[299px]:gap-1">
              <button type="button" onClick={() => setPanel('subs')} className={cx(ctrl, 'px-3.5 max-[359px]:px-2.5 bg-surface-800/90 border border-border-strong hover:bg-surface-700 text-text-primary')}>{tr('Cambios')}</button>
              <Button size="lg" onClick={startSecond} className="!h-11 shrink-0 max-[359px]:!px-3.5"><PlayIcon className="w-4 h-4" /><span>{tr('Iniciar 2ª parte')}</span></Button>
              <div className="flex items-center gap-2 max-[359px]:gap-1.5 max-[299px]:gap-1">
                {/* en las pantallas más estrechas, la táctica está en «Cambios» (pestaña «Táctica») */}
                <button type="button" onClick={() => setPanel('tactics')} className={cx(ctrl, 'px-3 max-[359px]:px-0 max-[359px]:w-10 max-[299px]:w-9 max-[339px]:hidden bg-surface-800/90 border border-border-strong hover:bg-surface-700 text-text-primary')} aria-label={tr('Táctica')}><TacticIcon /><span className="hidden sm:inline">{tr('Táctica')}</span></button>
                <button type="button" onClick={() => setSheet('stats')} className={cx(ctrl, 'w-11 max-[359px]:w-10 max-[299px]:w-9 bg-surface-800/90 border border-border-strong hover:bg-surface-700 text-text-primary')} aria-label={tr('Datos del partido')}><StatsIcon /></button>
              </div>
            </div>
          ) : !m.finished ? (
            <div className="flex items-center justify-between gap-2 max-[359px]:gap-1.5 max-[299px]:gap-1">
              <div className="relative shrink-0">
                <button type="button" onClick={() => setSkipOpen((o) => !o)} className={cx(ctrl, 'px-3.5 max-[359px]:px-2.5 max-[339px]:w-10 max-[299px]:w-9 max-[339px]:px-0 bg-surface-800/90 border border-border-strong hover:bg-surface-700 text-text-primary')} aria-expanded={skipOpen} aria-label={tr('Saltar')}><span className="max-[339px]:hidden">{tr('Saltar')}</span><SkipIcon className="w-4 h-4" /></button>
                {skipOpen && (
                  <div className="absolute bottom-full left-0 mb-2 w-48 osm-panel rounded-2xl p-1.5 osm-bubble-in">
                    {(m.phase === 'pre_match' || m.phase === 'first_half') && <button type="button" onClick={skipHT} className="w-full text-left rounded-xl px-3 py-2.5 font-osm text-[16px] font-bold uppercase text-text-primary hover:bg-surface-700">{tr('Al descanso')}</button>}
                    <button type="button" onClick={skipEnd} className="w-full text-left rounded-xl px-3 py-2.5 font-osm text-[16px] font-bold uppercase text-text-primary hover:bg-surface-700">{tr('Al final del partido')}</button>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 max-[359px]:gap-1.5 max-[299px]:gap-1">
                <button type="button" onClick={() => setPaused((p) => !p)} className={cx(ctrl, 'w-11 max-[359px]:w-10 max-[299px]:w-9 osm-btn')} aria-label={paused ? 'Reanudar' : 'Pausa'}>{paused ? <PlayIcon className="w-4 h-4" /> : <PauseIcon className="w-4 h-4" />}</button>
                <button type="button" onClick={cycleSpeed} className={cx(ctrl, 'w-14 max-[359px]:w-11 max-[299px]:w-10 osm-btn text-[18px]')} aria-label="Velocidad">{speed}X</button>
              </div>
              <div className="flex items-center gap-2 max-[359px]:gap-1.5 max-[299px]:gap-1">
                <button type="button" onClick={() => toggleCrowd()} className={cx(ctrl, 'w-11 max-[359px]:w-10 max-[299px]:w-9 border', crowdOn ? 'bg-accent/15 border-accent/60 text-accent' : 'bg-surface-800/90 border-border-strong text-text-primary')} aria-label={crowdOn ? 'Silenciar la afición' : 'Activar el sonido de la afición'} aria-pressed={crowdOn}><SpeakerIcon on={crowdOn} /></button>
                <button type="button" onClick={() => setPanel('subs')} className={cx(ctrl, 'px-3 max-[359px]:px-0 max-[359px]:w-10 max-[299px]:w-9 bg-surface-800/90 border border-border-strong hover:bg-surface-700 text-text-primary')} aria-label={tr('Táctica')}><TacticIcon /><span className="hidden sm:inline">{tr('Táctica')}</span></button>
                <button type="button" onClick={() => setSheet('stats')} className={cx(ctrl, 'w-11 max-[359px]:w-10 max-[299px]:w-9 bg-surface-800/90 border border-border-strong hover:bg-surface-700 text-text-primary')} aria-label={tr('Datos del partido')}><StatsIcon /></button>
              </div>
            </div>
          ) : null}
        </nav>}
      </section>

      {react && <Reactions key={react.seed} kind={react.kind} seed={react.seed} />}

      {sheet && (
        <div className="fixed inset-0 z-[60] flex items-end lg:items-stretch lg:justify-end">
          <div className="absolute inset-0 bg-black/55" onClick={() => setSheet(null)} />
          <div className="relative w-full lg:w-[440px] max-h-86d lg:max-h-none lg:h-full bg-surface-800 border border-border-strong rounded-t-3xl lg:rounded-none lg:rounded-l-3xl overflow-hidden flex flex-col animate-slide-up pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-border-default">
              <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                {[['stats', 'Estadísticas'], ['lineups', m.finished ? 'Notas' : 'Alineaciones'], ['feed', 'Comentarios'], ['results', 'Otros partidos']].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setSheet(k)} className={cx('px-3.5 h-8 rounded-full text-[12.5px] font-semibold whitespace-nowrap border transition-colors', sheet === k ? 'bg-text-primary text-surface-900 border-transparent' : 'text-text-secondary border-border-strong hover:bg-surface-700')}>{tr(l)}</button>
                ))}
              </div>
              <button type="button" onClick={() => setSheet(null)} className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-full text-text-secondary hover:bg-surface-700" aria-label="Cerrar"><XIcon /></button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {sheet === 'stats' && statsPanel}
              {sheet === 'lineups' && lineupsPanel}
              {sheet === 'feed' && feedPanel}
              {sheet === 'results' && resultsPanel}
            </div>
            <label className="flex items-center gap-2 px-4 py-3 border-t border-border-default cursor-pointer select-none">
              <input type="checkbox" checked={anim} onChange={(e) => toggleAnim(e.target.checked)} className="w-4 h-4 accent-accent" />
              <span className="text-[12.5px] text-text-secondary">{tr('Ver las ocasiones claras con el balón (y el VAR)')}</span>
            </label>
            <label className="flex items-center gap-2 px-4 pb-3 cursor-pointer select-none">
              <input type="checkbox" checked={crowdOn} onChange={(e) => toggleCrowd(e.target.checked)} className="w-4 h-4 accent-accent" />
              <span className="text-[12.5px] text-text-secondary">{tr('Sonido de la afición')}</span>
            </label>
            <label className="flex items-center gap-2 px-4 pb-3 cursor-pointer select-none">
              <input type="checkbox" checked={autoSubs} onChange={(e) => toggleAutoSubs(e.target.checked)} className="w-4 h-4 accent-accent" data-testid="auto-subs" />
              <span className="text-[12.5px] text-text-secondary">{tr('Cambios automáticos (los hace el ayudante)')}</span>
            </label>
          </div>
        </div>
      )}

      {panel && <TacticalCenter m={m} side={user} initialTab={panel} onClose={() => setPanel(null)} bump={bump} autoSubs={autoSubs} onAutoSubs={toggleAutoSubs} />}
    </div>
  )
}

function TacticalCenter({ m, side, initialTab, onClose, bump, autoSubs, onAutoSubs }) {
  const [tab, setTab] = useState(initialTab === 'tactics' ? 'tactics' : 'subs')
  const s = m.sides[side]
  const [outP, setOutP] = useState(m.pendingInjury && m.pendingInjury.side === side ? m.pendingInjury.pid : null)
  const [inP, setInP] = useState(null)
  const [tac, setTac] = useState({ formation: s.formation, ...s.tactics })
  const info = subsInfo(m, side)
  const atHT = m.phase === 'half_time'
  const allowed = canSub(m, side, atHT)
  const usedIn = new Set(s.subs.map((x) => x.in))
  const bench = s.bench.filter((pid) => !usedIn.has(pid))
  const outRole = outP ? s.onPitch.find((x) => x.pid === outP)?.role : null
  const confirmSub = () => {
    if (doSub(m, side, outP, inP)) { setOutP(null); setInP(null); bump() }
  }
  const apply = () => { setTactics(m, side, tac); bump(); onClose() }
  const injuredPid = m.pendingInjury && m.pendingInjury.side === side ? m.pendingInjury.pid : null

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-overlay" onClick={injuredPid ? undefined : onClose} />
      <div className="relative w-full max-w-3xl bg-surface-800 border border-border-strong rounded-t-2xl sm:rounded-2xl max-h-92d overflow-y-auto animate-slide-up pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-border-default flex items-center justify-between sticky top-0 bg-surface-800 z-10">
          <div>
            <h3 className="font-heading text-lg font-semibold text-text-primary">{tr('Centro táctico')}</h3>
            <p className="text-xs text-text-muted">{m.phase === 'half_time' ? tr('Descanso') : `${tr('Minuto')} ${displayMinute(m)}`} · {tr('Partido pausado')}</p>
          </div>
          <button type="button" onClick={onClose} className="w-9 h-9 inline-flex items-center justify-center rounded-full text-text-secondary hover:bg-surface-700"><XIcon /></button>
        </div>
        {injuredPid && <div className="mx-5 mt-4 rounded-2xl border border-accent-red/30 bg-accent-red/10 px-4 py-2.5 text-sm text-accent-red"><b>{m.players[injuredPid].name}</b> se ha lesionado{m.pendingInjury.name ? <>: <b>{m.pendingInjury.name.toLowerCase()}</b>{m.pendingInjury.days ? `, baja estimada de ${spanText(m.pendingInjury.days)}` : ''}</> : ''}. Realiza una sustitución.</div>}
        <div className="flex gap-1.5 px-5 pt-3 pb-1">
          {[['subs', 'Sustituciones'], ['tactics', 'Táctica']].map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={cx('px-4 h-8 rounded-full text-xs font-semibold border transition-colors', tab === k ? 'bg-text-primary text-surface-900 border-transparent' : 'text-text-secondary border-border-strong hover:bg-surface-700')}>{tr(l)}</button>)}
        </div>
        {tab === 'subs' && (
          <div className="p-5">
            <label className="mb-4 flex items-center gap-3 rounded-2xl border border-border-default bg-surface-700/40 px-3.5 py-2.5 cursor-pointer select-none">
              <span className={cx('relative w-10 h-6 rounded-full transition-colors shrink-0', autoSubs ? 'bg-accent' : 'bg-surface-600')}>
                <span className={cx('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all', autoSubs ? 'left-[18px]' : 'left-0.5')} />
              </span>
              <input type="checkbox" className="sr-only" checked={!!autoSubs} onChange={(e) => onAutoSubs?.(e.target.checked)} data-testid="auto-subs-tc" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-text-primary">{tr('Cambios automáticos')}</span>
                <span className="block text-[11px] text-text-muted">{tr(autoSubs ? 'El ayudante hace los cambios: cansados, lesionados y, si vas perdiendo, más ataque.' : 'Desactivado: los cambios los haces tú.')}</span>
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted mb-4">
              <span>{tr('Cambios')}: <b className="text-text-primary">{info.used}/{info.max}</b></span>
              <span>{tr('Ventanas')}: <b className="text-text-primary">{info.windows}/{info.maxWindows}</b></span>
              {atHT && <span className="text-accent-green">{tr('Descanso — ventana de sustitución gratuita')}</span>}
              {!allowed && <span className="text-accent-red">{tr('Límite de sustituciones alcanzado')}</span>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-[11px] font-semibold text-accent-red mb-2">{tr('Sale')}</div>
                <ul className="space-y-1">
                  {s.onPitch.map((sl) => {
                    const p = m.players[sl.pid]
                    const inj = s.injuries.some((i) => i.pid === sl.pid && !i.subbed)
                    return (
                      <li key={sl.pid}>
                        <button type="button" onClick={() => setOutP(sl.pid)} className={cx('w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left border', outP === sl.pid ? 'border-accent-red/50 bg-accent-red/10' : 'border-transparent hover:bg-surface-700/60')}>
                          <PosBadge pos={sl.role} size="sm" />
                          <span className="text-sm text-text-body flex-1 min-w-0 leading-tight [overflow-wrap:anywhere]">{p.name}{inj && <span className="text-accent-red font-black ml-1">+</span>}{s.yellows[sl.pid] ? <span className="inline-block w-2 h-3 rounded-[1px] bg-accent-gold ml-1 align-middle" /> : null}</span>
                          <span className="text-[10px] text-text-muted tabular-nums">{s.ratings[sl.pid]?.toFixed(1)}</span>
                          <FitnessBar value={s.fitness[sl.pid]} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-accent-green mb-2">{tr('Entra')}</div>
                <ul className="space-y-1 max-h-[380px] overflow-y-auto">
                  {bench.map((pid) => {
                    const p = m.players[pid]
                    const c = outRole ? compatOf(p, outRole) : null
                    return (
                      <li key={pid}>
                        <button type="button" onClick={() => setInP(pid)} className={cx('w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left border', inP === pid ? 'border-accent-green/50 bg-accent-green/10' : 'border-transparent hover:bg-surface-700/60')}>
                          <PosBadge pos={p.pos} size="sm" />
                          <span className="text-sm text-text-body flex-1 min-w-0 leading-tight [overflow-wrap:anywhere]">{p.name}</span>
                          {c != null && <span className={cx('w-2 h-2 rounded-full', compatLevel(c).dot)} title={compatLevel(c).label} />}
                          <RatingBadge value={c != null ? Math.round(slotPenalty(p.ovr, c)) : p.ovr} size="xs" />
                        </button>
                      </li>
                    )
                  })}
                  {bench.length === 0 && <li className="text-sm text-text-muted py-4 text-center">{tr('No quedan suplentes.')}</li>}
                </ul>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={onClose} disabled={!!injuredPid && allowed && bench.length > 0}>{tr('Cerrar')}</Button>
              <Button size="sm" onClick={confirmSub} disabled={!outP || !inP || !allowed}>{tr('Confirmar cambio')}</Button>
            </div>
            {injuredPid && <div className="mt-2 text-right"><button type="button" className="text-[11px] text-text-muted underline" onClick={() => { m.pendingInjury = null; bump(); onClose() }}>{tr('Seguir con el jugador tocado')}</button></div>}
          </div>
        )}
        {tab === 'tactics' && (
          <div className="p-5 space-y-4">
            <div>
              <div className="text-xs font-semibold text-text-secondary mb-1.5">{tr('Formación')}</div>
              <div className="grid grid-cols-5 gap-1.5">
                {FORMATION_KEYS.map((f) => <button key={f} type="button" onClick={() => setTac((t) => ({ ...t, formation: f }))} className={cx('py-2 rounded-lg text-xs font-heading font-bold border', tac.formation === f ? 'bg-accent text-on-accent border-accent' : 'border-border-strong text-text-secondary hover:bg-surface-700')}>{f}</button>)}
              </div>
              <p className="text-[11px] text-text-muted mt-1">{FORMATIONS[tac.formation].profile}</p>
            </div>
            {[['mentality', 'Mentalidad', MENTALITIES], ['style', 'Estilo de juego', STYLES], ['pressing', 'Presión', PRESSING], ['defLine', 'Línea defensiva', DEFLINES]].map(([k, l, opts]) => (
              <div key={k}>
                <div className="text-xs font-semibold text-text-secondary mb-1.5">{tr(l)}</div>
                <Segmented options={Object.entries(opts).map(([id, o]) => ({ id, label: tr(o.label) }))} value={tac[k]} onChange={(v) => setTac((t) => ({ ...t, [k]: v }))} size="sm" className="flex-wrap" />
                <p className="text-[11px] text-text-muted mt-1">{opts[tac[k]].summary}</p>
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" size="sm" onClick={onClose}>{tr('Cancelar')}</Button>
              <Button size="sm" onClick={apply}>{tr('Aplicar cambios')}</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
