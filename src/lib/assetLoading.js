import { useSyncExternalStore } from 'react'
// Las imágenes del mundo llegan en segundo plano en la web. Los componentes visibles se actualizan al recibirlas.
const subscribe = fn => { window.addEventListener('mfc-assets-ready', fn); return () => window.removeEventListener('mfc-assets-ready', fn) }
const snapshot = () => globalThis.__mfcAssetRevision || 0
export function useAssetRevision() { return useSyncExternalStore(subscribe, snapshot, () => 0) }
