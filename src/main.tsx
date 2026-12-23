import { installGamepad } from './lib/gamepad'
import { installTouch } from './lib/touch'
import { installApp, installed } from './lib/install'
import { installOffline } from './lib/offline'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/cinzel/latin-500.css'
import '@fontsource/cinzel/latin-700.css'
import '@fontsource/alegreya-sans-sc/latin-800.css'
import '@fontsource/crimson-pro/latin-400.css'
import '@fontsource/crimson-pro/latin-600.css'
import './styles.css'
import { installAudio } from './lib/audio'

installAudio()
installGamepad()
installTouch()
installApp()
installOffline(installed)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
