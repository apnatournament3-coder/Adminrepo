import { useEffect, useState } from 'react'
import { Download, RefreshCw, ShieldAlert } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { getSettings } from '../lib/api'
import { APP_VERSION, isVersionLower } from '../lib/utils'
import type { AppSettings } from '../lib/types'
import { Button } from './ui'

export function UpdateGate() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [nativeVersion, setNativeVersion] = useState(APP_VERSION)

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
    const t = window.setInterval(load, 60000)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    CapApp.getInfo()
      .then((info) => setNativeVersion(info.version || APP_VERSION))
      .catch(() => {})
  }, [])

  if (!settings) return null

  const min = settings.min_app_version || settings.app_version || APP_VERSION
  const latest = settings.app_version || min
  const needsUpdate = isVersionLower(nativeVersion, min) || (Boolean(settings.force_update) && isVersionLower(nativeVersion, latest))
  if (!needsUpdate) return null

  const url = settings.update_url || 'https://github.com/apnatournament3-coder/Adminrepo/releases/latest'

  return (
    <div className="update-gate" role="dialog" aria-modal="true">
      <div className="update-card">
        <div className="update-icon"><ShieldAlert size={28} /></div>
        <h2>Update required</h2>
        <p>
          Apka Tournament ka naya version available hai. Continue karne ke liye app update karo.
        </p>
        <div className="update-meta">
          <span>Your version: <b>{nativeVersion}</b></span>
          <span>Latest required: <b>{min}</b></span>
        </div>
        <div className="update-actions">
          <a className="btn btn-primary btn-lg btn-block" href={url} target="_blank" rel="noreferrer">
            <Download size={18} /> Download update
          </a>
          <Button variant="ghost" block icon={RefreshCw} onClick={() => window.location.reload()}>
            Maine update kar liya
          </Button>
        </div>
        <p className="update-note">Update install karne ke baad purana app uninstall karke naya install karo.</p>
      </div>
    </div>
  )
}
