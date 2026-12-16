import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, MailCheck } from 'lucide-react'
import { AuthShell } from '../../components/AppShell'
import { Alert, Button, Field, Input, Logo, Modal } from '../../components/ui'
import { AuthLayout, PasswordInput } from './Login'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { forgotPassword, signUp } from '../../lib/auth'
import { privacyPolicy, terms } from '../../lib/legal'
import { getSettings } from '../../lib/api'
import type { AppSettings } from '../../lib/types'
import { errorMessage, validateEmail, validatePhone, validateUsername } from '../../lib/utils'

export function Register() {
  const { session } = useAuth()
  const { success } = useToast()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null)
  const [emailSent, setEmailSent] = useState(false)
  const [policy, setPolicy] = useState<AppSettings | null>(null)

  useEffect(() => {
    getSettings().then(setPolicy).catch(() => null)
  }, [])

  if (session) return <Navigate to="/app" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (fullName.trim().length < 2) return setError('Enter your name.')
    if (!validateUsername(username.trim())) return setError('Username must be 3-20 letters, numbers or underscores.')
    if (!validateEmail(email.trim())) return setError('Enter a valid email address.')
    if (!validatePhone(phone.trim())) return setError('Enter a valid 10 digit Indian mobile number.')
    if (password.length < 8) return setError('Password must be at least 8 characters.')
    if (password !== confirm) return setError('Passwords do not match.')
    if (!accepted) return setError('Please accept the Terms and Privacy Policy.')

    setBusy(true)
    try {
      const result = await signUp({
        username: username.trim(),
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      })
      if (result.needsEmailConfirm) {
        setEmailSent(true)
      } else {
        success('Account created. Welcome to Apka Tournament!')
        navigate('/app', { replace: true })
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (emailSent) {
    return (
      <AuthLayout
        title="Confirm your email"
        sub="One quick step before you enter the arena."
        footer={<Link to="/login">Back to login</Link>}
      >
        <div className="auth-success">
          <span><MailCheck size={30} /></span>
          <h3>Check your inbox</h3>
          <p>
            We sent a confirmation link to <b>{email}</b>. Open it, then log in with your username,
            phone or email.
          </p>
          <Link to="/login" className="btn btn-primary">Go to login</Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create your account"
      sub="One unique account for playing, organising and verifying."
      footer={<p>Already registered? <Link to="/login">Log in</Link></p>}
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <form onSubmit={submit} className="form">
        <div className="form-two">
          <Field label="Full name">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" autoComplete="name" />
          </Field>
          <Field label="Username" hint="3-20 characters, no spaces">
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))}
              placeholder="pro_player"
              autoCapitalize="none"
              autoComplete="username"
            />
          </Field>
        </div>
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" autoComplete="email" />
        </Field>
        <Field label="Mobile number">
          <Input
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10 digit mobile"
            autoComplete="tel"
          />
        </Field>
        <div className="form-two">
          <Field label="Password">
            <PasswordInput value={password} onChange={setPassword} placeholder="Min 8 characters" />
          </Field>
          <Field label="Confirm password">
            <PasswordInput value={confirm} onChange={setConfirm} placeholder="Repeat password" />
          </Field>
        </div>

        <label className="check-row">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span>
            I am 18+ and accept the{' '}
            <button type="button" className="inline-link" onClick={() => setLegal('terms')}>Terms</button>{' '}
            and{' '}
            <button type="button" className="inline-link" onClick={() => setLegal('privacy')}>Privacy Policy</button>.
          </span>
        </label>

        <Button type="submit" size="lg" block loading={busy} icon={ArrowRight}>
          Create account
        </Button>
      </form>
      <div className="auth-secure">
        <CheckCircle2 size={14} /> Username, phone and email must each be unique.
      </div>

      <Modal
        open={legal !== null}
        onClose={() => setLegal(null)}
        title={legal === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}
        size="lg"
        footer={<Button onClick={() => setLegal(null)}>Done</Button>}
      >
        <div className="legal-scroll">
          <pre>{legal === 'privacy' ? (policy?.privacy_policy || privacyPolicy) : (policy?.terms || terms)}</pre>
        </div>
      </Modal>
    </AuthLayout>
  )
}

export function ForgotPassword() {
  const { session } = useAuth()
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  if (session) return <Navigate to="/app" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!username.trim() || !phone.trim() || !email.trim()) return setError('Username, phone and email are all required.')
    if (password.length < 8) return setError('New password must be at least 8 characters.')
    if (password !== confirm) return setError('Passwords do not match.')
    setBusy(true)
    try {
      await forgotPassword({
        username: username.trim(),
        phone: phone.trim(),
        email: email.trim(),
        newPassword: password,
      })
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="Recover your account"
      sub="We verify your username, registered mobile and email together before changing the password."
      footer={<p>Remembered it? <Link to="/login">Back to login</Link></p>}
    >
      {done ? (
        <div className="auth-success">
          <span><CheckCircle2 size={30} /></span>
          <h3>Password updated</h3>
          <p>Your new password is active. Log in with your username, phone or email.</p>
          <Link to="/login" className="btn btn-primary">Log in now</Link>
        </div>
      ) : (
        <>
          <Alert tone="info" title="Exact details required">
            All three details must match the account. Recovery is limited to keep accounts safe.
          </Alert>
          {error && <Alert tone="danger">{error}</Alert>}
          <form onSubmit={submit} className="form">
            <Field label="Username">
              <Input value={username} onChange={(e) => setUsername(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))} placeholder="Your username" autoCapitalize="none" />
            </Field>
            <div className="form-two">
              <Field label="Registered mobile">
                <Input
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10 digit mobile"
                />
              </Field>
              <Field label="Registered email">
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
              </Field>
            </div>
            <div className="form-two">
              <Field label="New password">
                <PasswordInput value={password} onChange={setPassword} placeholder="Min 8 characters" />
              </Field>
              <Field label="Confirm new password">
                <PasswordInput value={confirm} onChange={setConfirm} placeholder="Repeat password" />
              </Field>
            </div>
            <Button type="submit" size="lg" block loading={busy}>Set new password</Button>
          </form>
        </>
      )}
    </AuthLayout>
  )
}

export function PolicyPage({ mode }: { mode: 'privacy' | 'terms' }) {
  const [policy, setPolicy] = useState<AppSettings | null>(null)
  useEffect(() => {
    getSettings().then(setPolicy).catch(() => null)
  }, [])
  const body = mode === 'privacy' ? (policy?.privacy_policy || privacyPolicy) : (policy?.terms || terms)
  return (
    <div className="policy-page">
      <header>
        <Logo size={34} wordmark />
        <Link to="/" className="btn btn-ghost btn-sm">Back to home</Link>
      </header>
      <article>
        <h1>{mode === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}</h1>
        <pre>{body}</pre>
      </article>
      <footer>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/register">Create account</Link>
      </footer>
    </div>
  )
}
