import { useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck, Sparkles, Trophy, Wallet } from 'lucide-react'
import { AuthShell } from '../../components/AppShell'
import { Alert, Button, Field, Input, Logo } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { signIn } from '../../lib/auth'
import { errorMessage } from '../../lib/utils'

export function AuthLayout({
  title,
  sub,
  children,
  footer,
}: {
  title: string
  sub: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <AuthShell>
      <div className="auth-grid">
        <div className="auth-card">
          <div className="auth-card-head auth-card-head-center">
            <div className="auth-logo-mark"><Logo size={56} /></div>
            <h1>{title}</h1>
            <p>{sub}</p>
          </div>
          {children}
          {footer && <div className="auth-card-foot">{footer}</div>}
        </div>
      </div>
    </AuthShell>
  )
}

export function PasswordInput({
  value,
  onChange,
  placeholder = 'Enter password',
  id,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  id?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="password-wrap">
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="current-password"
        required
      />
      <button type="button" className="password-eye" onClick={() => setShow((s) => !s)} aria-label="Toggle password">
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  )
}

export function Login() {
  const { session, configured } = useAuth()
  const { success, error: toastError } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (session) return <Navigate to="/app" replace />

  const from = (location.state as { from?: string } | null)?.from || '/app'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!identifier.trim() || !password) {
      setError('Enter your username/email/phone and password.')
      return
    }
    setBusy(true)
    try {
      await signIn(identifier, password)
      success('Welcome back!')
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      sub="Log in with your username, mobile number or email."
      footer={
        <p>
          New to Apka Tournament? <Link to="/register">Create an account</Link>
        </p>
      }
    >
      {!configured && (
        <Alert tone="warn" title="Backend not connected">
          Add your Supabase keys to the environment to enable login. See README.md.
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      <form onSubmit={submit} className="form">
        <Field label="Username / mobile / email" htmlFor="login-id">
          <Input
            id="login-id"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="e.g. pro_player or 98765xxxxx"
            autoCapitalize="none"
            autoComplete="username"
            inputMode="email"
          />
        </Field>
        <Field label="Password" htmlFor="login-pass">
          <PasswordInput id="login-pass" value={password} onChange={setPassword} />
        </Field>
        <div className="form-between">
          <span />
          <Link to="/forgot" className="text-link">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" block loading={busy} icon={ArrowRight}>
          Log in
        </Button>
      </form>
      <div className="auth-secure">
        <ShieldCheck size={14} /> Protected by rate limits and server-side wallet checks.
      </div>
    </AuthLayout>
  )
}
