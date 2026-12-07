import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './calm.css'
import { applyDesign, isCalm } from './lib/design'
import { installErrorReporting } from './lib/errors'

applyDesign()
installErrorReporting()

const root = createRoot(document.getElementById('root')!)

// The public label page (/l/LR-XXXXXX, the QR target) must open fast on a phone
// with weak signal, so it loads on its own: no router, map, charts or database
// client. Everything else loads the full app.
if (/^\/l\/[^/]+\/?$/i.test(window.location.pathname)) {
  ;(isCalm ? import('./calm/label/CalmLabelPage') : import('./label/LabelStandalone')).then(({ default: LabelStandalone }) =>
    root.render(
      <StrictMode>
        <LabelStandalone />
      </StrictMode>,
    ),
  )
} else {
  import('./AppRoot').then(({ default: AppRoot }) =>
    root.render(
      <StrictMode>
        <AppRoot />
      </StrictMode>,
    ),
  )
}
