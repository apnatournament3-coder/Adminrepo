import { useEffect, useState } from 'react'
import { Download, RefreshCw, ShieldAlert, X } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { getSettings } from '../lib/api'
import { APP_VERSION, isVersionLower } from '../lib/utils'
import type { AppSettings } from '../lib/types'
import { Button } from './ui'

export function UpdateGate() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [nativeVersion, setNativeVersion] = useState(APP_VERSION)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const s = await getSettings()
        if (alive) setSettings(s)
      } catch {
        /* silent */
      }
    }
    void load()
    const t = window.setInterval(load, 120000)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    CapApp.getInfo()
      .then((info) => {
        const v = (info.version || '').trim()
        if (v) setNativeVersion(v)
      })
      .catch(() => {})
  }, [])

  if (!settings || dismissed) return null

  const min = (settings.min_app_version || '').trim()
  const latest = (settings.app_version || min || APP_VERSION).trim()
  const current = (nativeVersion || APP_VERSION).trim()

  // Only block when we have a valid min version and current is actually lower.
  const mustUpdate = Boolean(min) && isVersionLower(current, min)
  const optionalUpdate = !mustUpdate && Boolean(settings.force_update) && Boolean(latest) && isVersionLower(current, latest)
  if (!mustUpdate && !optionalUpdate) return null

  const url = settings.update_url || 'https://github.com/apnatournament3-coder/Adminrepo/releases/latest'

  return (
    <div className="update-gate" role="dialog" aria-modal="true">
      <div className="update-card">
        {!mustUpdate && (
          <button className="update-close" onClick={() => setDismissed(true)} aria-label="Close"><X size={18} /></button>
        )}
        <div className="update-icon"><ShieldAlert size={28} /></div>
        <h2>{mustUpdate ? 'Update required' : 'New update available'}</h2>
        <p>
          {mustUpdate
            ? 'Naya version available hai. App use karne ke liye update karo.'
            : 'Naya version available hai. Aap abhi update kar sakte ho.'}
        </p>
        <div className="update-meta">
          <span>Your version: <b>{current}</b></span>
          <span>Latest: <b>{latest}</b></span>
        </div>
        <div className="update-actions">
          <a className="btn btn-primary btn-lg btn-block" href={url} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); window.open(url, '_blank'); }}>
            <Download size={18} /> Download update
          </a>
          {!mustUpdate ? (
            <Button variant="ghost" block onClick={() => setDismissed(true)}>
              Baad me
            </Button>
          ) : (
            <Button variant="ghost" block onClick={() => window.location.reload()}>
              Refresh
            </Button>
          )}
        </div>
        <p className="update-note">Is version ke baad chhote UI updates automatic milenge.</p>
      </div>
    </div>
  )
}
