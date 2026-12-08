// El coeficiente UEFA solo compara asociaciones europeas. Los demás países conservan orden alfabético.
export function countryOrder(countries, myCountry, ranking, names) {
  const ranks = new Map(ranking.map((r, i) => [r.code, i]))
  return [...countries].sort((a, b) => {
    if (a === myCountry && b !== myCountry) return -1
    if (b === myCountry && a !== myCountry) return 1
    const ar = ranks.get(a), br = ranks.get(b)
    if (ar != null && br != null) return ar - br
    if (ar != null) return -1
    if (br != null) return 1
    return (names[a]?.name || a).localeCompare(names[b]?.name || b, 'es')
  })
}
