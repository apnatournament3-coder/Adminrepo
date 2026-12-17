import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { Lock, ShieldCheck, Store, Unlock, Wrench } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { toggleMyRole } from '../lib/api'
import { useToast } from '../context/ToastContext'
import { Button, Logo } from './ui'
import { errorMessage } from '../lib/utils'

export function Splash() {
  return (
    <div className="splash">
      <div className="splash-inner">
        <img src="/logo.png" alt="Apka Tournament" className="splash-logo-img" />
        <div className="splash-loader">
          <span className="splash-dot" />
          <span className="splash-dot" />
          <span className="splash-dot" />
        </div>
        <p className="splash-loading-text">Loading</p>
      </div>
    </div>
  )
}

export function Protected() {
  const { session, loading, configured } = useAuth()
  const location = useLocation()

  if (!configured) {
    return (
      <div className="splash">
        <div className="setup-card">
          <Logo size={52} wordmark />
          <h2>Connect your Supabase project</h2>
          <p>
            Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to your environment,
            then rebuild. Full setup steps are in <code>README.md</code>.
          </p>
          <Link to="/" className="btn btn-primary">Back to home</Link>
        </div>
      </div>
    )
  }
  if (loading) return <Splash />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

export function RoleGate({ role }: { role: 'organiser' | 'checker' | 'admin' }) {
  const { profile, refreshProfile } = useAuth()
  const { toast } = useToast()

  if (!profile) return <Splash />

  const granted =
    role === 'organiser' ? profile.can_organise : role === 'checker' ? profile.can_check : profile.is_admin
  const enabled =
    role === 'organiser' ? profile.organise_on : role === 'checker' ? profile.check_on : profile.admin_access
  const meta = {
    organiser: {
      title: 'Organiser tools',
      icon: Store,
      text: 'Create brackets, share room details, submit winner proof and track organiser earnings.',
    },
    checker: {
      title: 'Scam checker desk',
      icon: ShieldCheck,
      text: 'Verify winner screenshots, full-match recordings and approve payouts fairly.',
    },
    admin: {
      title: 'Admin panel',
      icon: Lock,
      text: 'Manage users, payments, balances, tournaments and platform security.',
    },
  }[role]

  const enable = async () => {
    try {
      await toggleMyRole(role, true)
      await refreshProfile()
      toast(`${meta.title} enabled.`, 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  if (!granted) {
    return (
      <div className="gate-page">
        <div className="gate-card">
          <span className="gate-icon">
            <Lock size={28} />
          </span>
          <h1>{meta.title} locked</h1>
          <p>
            {role === 'admin'
              ? 'Open Settings and tap the app logo 10 times, then enter the admin password. Only 3 attempts are allowed per day.'
              : `Admin has not granted ${role} access to @${profile.username} yet. You can request it from Support.`}
          </p>
          {role === 'admin' ? (
            <Link to="/app/settings" className="btn btn-primary">
              <Unlock size={17} /> Go to Settings
            </Link>
          ) : (
            <div className="gate-actions">
              <Link to="/app/support" className="btn btn-primary">Contact admin</Link>
              <Link to="/app" className="btn btn-ghost">Back to app</Link>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (!enabled) {
    return (
      <div className="gate-page">
        <div className="gate-card">
          <span className="gate-icon">
            <meta.icon size={28} />
          </span>
          <h1>Turn on {meta.title}</h1>
          <p>{meta.text} Access is granted, but the workspace toggle is off.</p>
          <div className="gate-actions">
            <Button onClick={enable}>Turn on workspace</Button>
            <Link to="/app" className="btn btn-ghost">Back to app</Link>
          </div>
        </div>
      </div>
    )
  }

  return <Outlet />
}

export function NotFound() {
  return (
    <div className="gate-page">
      <div className="gate-card">
        <span className="gate-icon">
          <Wrench size={28} />
        </span>
        <h1>Page not found</h1>
        <p>The page you opened does not exist or was moved.</p>
        <Link to="/app" className="btn btn-primary">Back to dashboard</Link>
      </div>
    </div>
  )
}
