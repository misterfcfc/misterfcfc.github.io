import { useEffect, useState } from 'react'
import { BrandMark, Crest } from './ui'
import { idbReadSummary } from '../lib/save'
import { slotKey } from '../lib/slots'
import { useGame } from '../store'
import stadium from '../assets/cover-stadium.jpg'
import InstallButton from './InstallButton'
import { LANGUAGES, COVER_TEXT, getLanguage, saveLanguage } from '../lib/languages'

function Mark() {
  return <div className="flex items-center gap-3"><BrandMark className="w-12 h-12 rounded-2xl" /><span className="font-brand font-bold tracking-tight text-2xl text-white">Míster <span className="text-[#bce47a]">FC</span></span></div>
}
export default function Cover({ initial = 'cover' }) {
  const [view, setView] = useState(initial)
  const [language, setLanguage] = useState(getLanguage)
  const t = COVER_TEXT[language]
  const changeLanguage = (lang) => { saveLanguage(lang); setLanguage(lang) }
  useEffect(() => { document.documentElement.lang = language }, [language])
  const [slots, setSlots] = useState(null)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  const { openSlot, state, activeSlot, switchSaving } = useGame()
  useEffect(() => {
    if (view !== 'slots') return
    let live = true
    setSlots(null); setError('')
    ;(async () => {
      const results = []
      for (let i = 1; i <= 3; i++) {
        // La carrera en memoria es la información más reciente; no leerla ni desempaquetarla otra vez.
        if (state && i === activeSlot) {
          results.push({ clubId: state.clubId, club: state.clubs?.[state.clubId]?.name || 'Equipo', manager: state.manager?.name || 'Míster', year: state.seasonYear, date: state.date })
          continue
        }
        const result = await idbReadSummary(slotKey(i))
        if (!result.ok) { if (live) setError(t.error); return }
        results.push(result.value)
      }
      if (live) setSlots(results)
    })()
    return () => { live = false }
  }, [view, language, state, activeSlot])
  const open = async (n) => {
    if (opening || switchSaving || !slots || error) return
    setOpening(true)
    try {
      if (!(await openSlot(n))) { setError('No se ha podido abrir la carrera. Comprueba el almacenamiento y vuelve a intentarlo.'); return }
    } finally { setOpening(false) }
  }
  return <main data-testid="portada" className="relative min-h-dvh-safe text-white overflow-hidden bg-[#07130e]" style={{backgroundImage:`linear-gradient(90deg, rgba(5,16,12,.96) 0%, rgba(5,18,13,.83) 48%, rgba(4,14,11,.48) 100%), linear-gradient(0deg, rgba(3,14,10,.83), transparent 48%), url(${stadium})`,backgroundSize:'cover',backgroundPosition:'center'}}>
    <div className="relative mx-auto max-w-7xl px-5 sm:px-10 min-h-dvh-safe flex flex-col">
      <header className="py-6 flex items-center justify-between"><Mark /><span className="text-[10px] tracking-[.25em] uppercase text-white/50 font-bold hidden sm:block">Football management</span></header>
      {view === 'cover' && <section className="flex-1 flex flex-col justify-center items-start py-12 max-w-2xl">
        <div className="flex items-center gap-3 text-[#c4e98d] text-xs uppercase tracking-[.28em] font-bold"><span className="h-px w-10 bg-[#bce47a]" />{t.tag}</div>
        <h1 className="font-heading mt-5 text-[clamp(4rem,12vw,8rem)] font-bold leading-[.85] tracking-tight">MÍSTER <span className="text-[#bce47a]">FC</span></h1>
        <p className="mt-6 max-w-md text-white/75 text-base sm:text-lg leading-relaxed">{t.description}</p>
        <div className="mt-9 flex flex-col sm:flex-row gap-3 w-full sm:w-auto"><button type="button" data-testid="portada-jugar" onClick={() => setView('slots')} className="h-14 min-w-56 rounded-full bg-[#bce47a] px-8 text-[#102115] font-bold text-base shadow-xl hover:bg-[#d5f7a0] transition">{t.play} <span className="ml-8">→</span></button><InstallButton /></div>
      </section>}
      {view === 'languages' && <section className="flex-1 flex flex-col justify-center max-w-lg py-10"><button onClick={() => setView('cover')} className="text-white/70 text-sm text-left mb-5">← {t.back}</button><div className="text-[#bce47a] text-xs uppercase tracking-[.25em] font-bold">{t.settings}</div><h1 className="font-heading text-4xl font-bold mt-2"> {t.languageTitle}</h1><p className="text-white/70 mt-3 text-sm">{t.partial}</p><div className="mt-6 space-y-2">{LANGUAGES.map(([code,name]) => <button type="button" key={code} onClick={() => changeLanguage(code)} className={`w-full rounded-xl border px-4 py-3 flex justify-between text-sm text-left transition ${code === language ? 'border-[#bce47a] bg-[#bce47a]/15' : 'border-white/15 bg-black/25 hover:bg-white/10'}`}><span>{name}</span><span className="text-[#bce47a]">{code === language ? t.current : '→'}</span></button>)}</div></section>}
      {view === 'slots' && <section className="flex-1 flex flex-col justify-center max-w-2xl py-10"><button onClick={() => setView('cover')} className="text-white/70 text-sm text-left mb-5">← {t.home}</button><div className="text-[#bce47a] text-xs uppercase tracking-[.25em] font-bold">{t.career}</div><h1 className="font-heading text-4xl sm:text-5xl font-bold mt-2">{t.pick}</h1><p className="text-white/65 mt-3 text-sm">{t.slots}</p>
        {switchSaving && <div role="status" data-testid="guardando-cambio-carrera" className="mt-5 rounded-xl border border-[#bce47a]/30 bg-[#132a1e] p-3 text-sm text-white/85">Guardando tu carrera antes de cambiar…</div>}
        {error && <div role="alert" className="mt-5 rounded-xl bg-red-900/80 border border-red-400/60 p-4 text-sm">{error} <button onClick={() => { setView('cover'); }} className="underline ml-2"> {t.back}</button></div>}
        {!slots && !error && <p className="mt-8 text-sm text-white/70">{t.check}</p>}
        {slots && <div className="space-y-3 mt-7">{slots.map((s,i) => <button type="button" key={i} disabled={opening || switchSaving} data-testid={`ranura-${i+1}`} onClick={() => open(i+1)} className="w-full flex items-center gap-4 rounded-2xl border border-white/20 bg-[#0b1c17]/85 hover:bg-[#17382a] hover:border-[#bce47a]/70 px-5 py-4 text-left transition disabled:opacity-50"><div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0">{s ? <Crest id={s.clubId} className="w-9 h-9" /> : <span className="text-white/55 text-2xl">+</span>}</div><span className="min-w-0 flex-1"><span className="block text-[10px] text-[#bce47a] tracking-[.2em] uppercase font-bold">{t.careerNumber} {i+1}</span><span className="block mt-1 font-bold text-base truncate">{s ? s.club : t.newCareer}</span><span className="block text-xs text-white/60 mt-1">{s ? `${s.manager} · ${t.season} ${s.year}/${s.year+1} · ${s.date?.split('-').reverse().join('/') || ''}` : t.available}</span></span><span className="text-white/60 text-xl">→</span></button>)}</div>}
      </section>}
      <footer className="py-6 text-[10px] text-white/35 uppercase tracking-[.22em]">{t.footer}</footer>
    </div>
  </main>
}
