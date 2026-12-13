import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The page font ships with the app (SIL Open Font License), so a page makes no request to a font service.
import '@fontsource-variable/instrument-sans/wdth.css'
import '@fontsource-variable/instrument-sans/wdth-italic.css'
import './index.css'
import './vendor/palstack-motion-kit/motion.css'
import './vendor/palstack-ui-kit/ui-tokens.css'
import './vendor/palstack-ui-kit/fab-menu.css'
import './vendor/palstack-ui-kit/tab-row.css'
import './motion/motion.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
