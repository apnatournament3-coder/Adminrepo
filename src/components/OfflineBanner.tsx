import { useEffect, useState } from 'react'
import { WifiOff, RefreshCw } from 'lucide-react'

export function OfflineBanner() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)

  useEffect(() => {
    const goOffline = () => setOffline(true)
    const goOnline = () => setOffline(false)
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    return () => {
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    }
  }, [])

  if (!offline) return null

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: '#0b0d14',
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
          The app will continue automatically when your connection is back.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 20px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.2)',
            background: '#2a3050',
            color: '#fff',
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          <RefreshCw size={18} /> Retry
        </button>
      </div>
    </div>
  )
}
