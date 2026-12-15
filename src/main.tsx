import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import { App } from './App'
import './styles.css'
import { initSoundSystem } from './lib/sound'

async function setupNative() {
  if (!Capacitor.isNativePlatform()) return
  try {
    await StatusBar.setOverlaysWebView({ overlay: false })
    await StatusBar.setStyle({ style: Style.Dark })
    await StatusBar.setBackgroundColor({ color: '#06080f' })
  } catch {
    /* ignore */
  }

  CapApp.addListener('backButton', ({ canGoBack }) => {
    const path = window.location.pathname
    const roots = new Set(['/', '/login', '/register', '/forgot', '/app'])
    if (!roots.has(path)) {
      window.history.back()
      return
    }
    // On root pages, exit only from main entry points.
    if (path === '/login' || path === '/' || path === '/app') {
      CapApp.exitApp()
      return
    }
    if (canGoBack) window.history.back()
    else CapApp.exitApp()
  }).catch(() => {})
}

void setupNative()
initSoundSystem()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
