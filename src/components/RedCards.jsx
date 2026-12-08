// Las expulsiones guardadas por el motor completo; no inferir tarjetas en simulaciones sin incidencias.
export const expulsions = (f, side) => (f?.r?.c || []).filter((c) => c[0] === side && (c[2] === 'R' || c[2] === 'YR'))

export function RedCards({ cards = [], players, team }) {
  if (!cards.length) return null
  const label = cards.map((c) => `${players?.[c[1]]?.name || 'Jugador expulsado'} ${c[3]}'${c[2] === 'YR' ? ' (doble amarilla)' : ''}`).join(', ')
  return <span className="inline-flex items-center gap-0.5 shrink-0" aria-label={`${team || 'Equipo'}: ${label}`} title={label} data-testid="tarjeta-roja"><span className="inline-block w-[9px] h-3 rounded-[2px] bg-[#ef4444]" />{cards.length > 1 && <span className="text-[10px] font-bold text-accent-red">{cards.length}</span>}</span>
}

export function RedCardDetails({ f, players, scoreGap = false }) {
  const home = expulsions(f, 0), away = expulsions(f, 1)
  if (!home.length && !away.length) return null
  const list = (cards) => cards.map((c, i) => <div key={`${c[1]}-${i}`}><span className="inline-block w-[7px] h-2.5 rounded-[1px] bg-[#ef4444] mr-1" />{players?.[c[1]]?.name || 'Jugador expulsado'} {c[3]}'{c[2] === 'YR' ? ' (2.ª amarilla)' : ''}</div>)
  return <div className={`grid ${scoreGap ? "grid-cols-[1fr_auto_1fr] gap-2" : "grid-cols-2 gap-3"} mt-1 text-[10px] text-text-muted`} data-testid="expulsados"><div className="text-right break-words">{list(home)}</div>{scoreGap && <div className={scoreGap === 12 ? "min-w-12" : "min-w-14"} />}<div className="break-words">{list(away)}</div></div>
}
