import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'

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
        background: 'rgba(10,12,20,0.96)',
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
          maxWidth: 420,
          width: '100%',
          background: '#15192b',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 16,
          padding: 28,
          textAlign: 'center',
          color: '#e8eaf0',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
          <WifiOff size={48} strokeWidth={1.5} />
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>No internet connection</h2>
        <p style={{ margin: 0, opacity: 0.85, lineHeight: 1.5 }}>
          Internet nahi hai. Kripya apna connection check karein. Connection wapas aate hi app khud chalne lagega.
        </p>
      </div>
    </div>
  )
}
