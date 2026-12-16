import { useEffect, useState } from 'react'
import { Download, RefreshCw, ShieldAlert, X } from 'lucide-react'
import { getSettings } from '../lib/api'
import {
  getCurrentAppVersion,
  getUpdateStatus,
  openUpdateUrl,
  registerUpdateModal,
  type UpdateStatus,
} from '../lib/update'
import type { AppSettings } from '../lib/types'
import { Button } from './ui'

export function UpdateGate() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [nativeVersion, setNativeVersion] = useState('')
  const [manual, setManual] = useState<UpdateStatus | null>(null)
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
    void getCurrentAppVersion().then((v) => setNativeVersion(v))
  }, [])

  useEffect(() => {
    return registerUpdateModal((status) => {
      setManual(status)
      setDismissed(false)
    })
  }, [])

  const auto = getUpdateStatus(settings, nativeVersion)
  const status = manual ?? auto
  if (!status.hasUpdate) return null

  const mustUpdate = status.mustUpdate
  const forceGate = Boolean(settings?.force_update) && auto.hasUpdate
  const autoOpen = auto.hasUpdate && (mustUpdate || forceGate)
  if (!manual && !autoOpen) return null
  if (!mustUpdate && dismissed) return null

  const close = () => {
    if (mustUpdate) return
    setManual(null)
    setDismissed(true)
  }

  return (
    <div className="update-gate" role="dialog" aria-modal="true">
      <div className="update-card">
        {!mustUpdate && (
          <button className="update-close" onClick={close} aria-label="Close"><X size={18} /></button>
        )}
        <div className="update-icon"><ShieldAlert size={28} /></div>
        <h2>{mustUpdate ? 'Update required' : 'New update available'}</h2>
        <p>
          {mustUpdate
            ? 'A new version is required. Please update the app to continue.'
            : 'A new version is available. You can update now.'}
        </p>
        <div className="update-meta">
          <span>Your version: <b>{status.current}</b></span>
          <span>Latest: <b>{status.latest}</b></span>
        </div>
        <div className="update-actions">
          <a className="btn btn-primary btn-lg btn-block" href={status.url} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); openUpdateUrl(status.url); }}>
            <Download size={18} /> Download update
          </a>
          {!mustUpdate ? (
            <Button variant="ghost" block onClick={close}>
              Later
            </Button>
          ) : (
            <Button variant="ghost" block onClick={() => window.location.reload()}>
              Refresh
            </Button>
          )}
        </div>
        <p className="update-note">Future small updates will be delivered automatically.</p>
      </div>
    </div>
  )
}
