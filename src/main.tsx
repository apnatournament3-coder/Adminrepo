import { StrictMode, Component, type ReactNode } from 'react'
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

class ErrorBoundary extends Component<{children: ReactNode}, {error: any}> {
  constructor(props:any){ super(props); this.state={error:null}; }
  static getDerivedStateFromError(error:any){ return {error}; }
  componentDidCatch(error:any, info:any){ console.error('App crash', error, info); }
  render(){
    if(this.state.error){
      return (
        <div style={{minHeight:'100vh',background:'#0b0f17',color:'#fff',padding:24,fontFamily:'sans-serif'}}>
          <h2 style={{marginBottom:12}}>Something went wrong</h2>
          <p style={{opacity:.8,marginBottom:16}}>Please go back and try again.</p>
          <button onClick={()=>{ this.setState({error:null}); window.history.back(); }} style={{padding:'10px 14px',borderRadius:10,border:0,background:'#7c5cff',color:'#fff',fontWeight:700}}>Go back</button>
          <pre style={{marginTop:16,whiteSpace:'pre-wrap',fontSize:12,opacity:.7}}>{String(this.state.error?.message||this.state.error)}</pre>
        </div>
      );
    }
    return this.props.children as any;
  }
}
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
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
