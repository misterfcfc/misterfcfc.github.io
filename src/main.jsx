import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts.css'
import './index.css'
import { installDiag } from './lib/diag'
import { GameProvider } from './store'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { startOffline } from './lib/offline'

// Evita el menú contextual del navegador en la interfaz, sin afectar a campos de texto.
document.addEventListener('contextmenu', (event) => {
  const target = event.target
  if (!(target instanceof Element) || !target.closest('#root, #mfc-layer')) return
  if (target.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) return
  event.preventDefault()
})

installDiag()

// tras actualizar a una versión nueva se entra con «?v=…» (para saltarse la caché): se quita de la dirección
try { if (/[?&]v=/.test(window.location.search)) window.history.replaceState(null, '', window.location.pathname + window.location.hash) } catch { /* nada */ }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <div id="app-scroll">
      <ErrorBoundary>
        <GameProvider>
          <App />
        </GameProvider>
      </ErrorBoundary>
    </div>
    <div id="mfc-layer" />
  </StrictMode>,
)

// versión web: guardar esta versión en el móvil para poder jugar sin conexión (src/lib/offline.js, web/sw.js)
startOffline()
