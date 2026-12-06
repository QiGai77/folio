import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/noto-serif-sc/400.css'
import '@fontsource/noto-serif-sc/700.css'
import './styles/base.css'
import './styles/code.css'
import App from './App.tsx'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add('native')
  CapApp.addListener('backButton', ({ canGoBack }) => {
    const closer = document.querySelector('.voice-layer .vb.end, .sheet-back, .pai-card button[aria-label="收起"]') as HTMLElement | null
    if (closer) { closer.click(); return }
    if (canGoBack && location.hash && location.hash !== '#/') history.back(); else CapApp.exitApp()
  })
} else if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
}
