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

// Report real network failures / recoveries so the offline overlay can react even
// when the browser's online flag is unreliable.
const nativeFetch = window.fetch.bind(window)
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  nativeFetch(input, init).then(
    (res) => {
      window.dispatchEvent(new Event('app:network-ok'))
      return res
    },
    (err) => {
      if (!(err && (err as Error).name === 'AbortError')) {
        window.dispatchEvent(new Event('app:network-error'))
      }
      throw err
    },
  )) as typeof window.fetch

// Offline-capable app shell for the installed web app.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => null)
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
