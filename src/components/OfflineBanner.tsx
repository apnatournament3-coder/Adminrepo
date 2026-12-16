import { useEffect, useState } from 'react'
import { Loader2, RefreshCw, WifiOff } from 'lucide-react'

declare global {
  interface Window {
    __AT_APP_MOUNTED__?: boolean
    __atHideBootOffline?: () => void
    __atShowBootOffline?: (kind: 'offline' | 'error') => void
  }
}

export function OfflineBanner() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)
  const [checking, setChecking] = useState(false)
  const [stillOffline, setStillOffline] = useState(false)

  useEffect(() => {
    // React is alive now: replace the static HTML boot fallback with the in-app overlay.
    window.__AT_APP_MOUNTED__ = true
    document.getElementById('boot-offline')?.remove()

    const goOffline = () => {
      setStillOffline(false)
      setOffline(true)
    }
    const goOnline = () => {
      setStillOffline(false)
      setOffline(false)
    }
    const networkError = () => {
      setOffline(true)
    }
    const networkOk = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine !== false) setOffline(false)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && typeof navigator !== 'undefined' && navigator.onLine === false) {
        setOffline(true)
      }
    }

    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    window.addEventListener('app:network-error', networkError)
    window.addEventListener('app:network-ok', networkOk)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
      window.removeEventListener('app:network-error', networkError)
      window.removeEventListener('app:network-ok', networkOk)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  // While the browser claims it is online but requests are failing, probe until
  // the connection actually works again; the overlay stays until then.
  useEffect(() => {
    if (!offline) return
    if (typeof navigator === 'undefined' || navigator.onLine === false) return
    let cancelled = false
    const probe = () => {
      if (cancelled) return
      if (navigator.onLine === false) {
        return
      }
      fetch(`/manifest.webmanifest?probe=${Date.now()}`, { cache: 'no-store' })
        .then((res) => {
          if (!cancelled && res && res.ok) setOffline(false)
        })
        .catch(() => {
          /* still offline — keep the overlay */
        })
    }
    const id = window.setInterval(probe, 5000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [offline])

  if (!offline) return null

  const retry = async () => {
    if (checking) return
    setChecking(true)
    setStillOffline(false)
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline')
      const res = await fetch(`/manifest.webmanifest?retry=${Date.now()}`, { cache: 'no-store' })
      if (!res || !res.ok) throw new Error('offline')
      setOffline(false)
      window.location.reload()
    } catch {
      setStillOffline(true)
      window.setTimeout(() => setStillOffline(false), 2500)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: '#07090f',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      role="alert"
      aria-live="assertive"
    >
      <div
        style={{
          maxWidth: 440,
          width: '100%',
          background: '#161a2c',
          border: '1px solid rgba(255,255,255,0.14)',
          borderRadius: 20,
          padding: 32,
          textAlign: 'center',
          color: '#f0f2f8',
          boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18, color: '#f59e0b' }}>
          <WifiOff size={56} strokeWidth={1.5} />
        </div>
        <h2 style={{ margin: '0 0 10px', fontSize: 22, fontWeight: 700 }}>No Internet Connection</h2>
        <p style={{ margin: '0 0 8px', opacity: 0.9, lineHeight: 1.6, fontSize: 15 }}>
          You are offline. Please check your mobile data or Wi‑Fi and try again.
        </p>
        <p style={{ margin: '0 0 24px', opacity: 0.7, lineHeight: 1.5, fontSize: 13 }}>
          {stillOffline
            ? 'Still offline. Check your internet connection.'
            : 'The app will continue automatically when your connection is back.'}
        </p>
        <button
          type="button"
          onClick={retry}
          disabled={checking}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 20px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.2)',
            background: '#2a3050',
            color: '#fff',
            cursor: checking ? 'default' : 'pointer',
            opacity: checking ? 0.65 : 1,
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          {checking ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <RefreshCw size={18} />}
          {checking ? 'Checking…' : 'Retry'}
        </button>
      </div>
    </div>
  )
}
