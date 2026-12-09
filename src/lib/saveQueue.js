// Una sola transacción de escritura a la vez, en el orden en que se solicitaron.
export function createSaveQueue(writer) {
  const waiting = []
  let active = false
  const next = () => {
    if (active || !waiting.length) return
    active = true
    const { snapshot, resolve } = waiting.shift()
    let result
    try { result = writer(snapshot) } catch { result = false }
    Promise.resolve(result).then((ok) => resolve(!!ok), () => resolve(false)).finally(() => { active = false; next() })
  }
  return (snapshot) => new Promise((resolve) => { waiting.push({ snapshot, resolve }); next() })
}
