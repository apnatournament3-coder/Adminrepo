import { Download, RefreshCw, ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { APP_VERSION, isVersionLower } from '../lib/utils'
import { Button } from './ui'

export function UpdateGate() {
  const { settings } = useAuth()
  if (!settings) return null

  const min = settings.min_app_version || settings.app_version || APP_VERSION
  const needsUpdate = Boolean(settings.force_update) || isVersionLower(APP_VERSION, min)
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
          <span>Your version: <b>{APP_VERSION}</b></span>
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
