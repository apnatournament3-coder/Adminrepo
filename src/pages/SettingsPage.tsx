import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BadgeCheck,
  Camera,
  ChevronRight,
  FileText,
  KeyRound,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  Mail,
  Megaphone,
  MonitorSmartphone,
  Phone,
  Save,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
  Smartphone,
  Store,
  Trophy,
  Unlock,
  User,
  UserCog,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { getSettings, mySessions, revokeMySession, revokeOtherSessions, toggleMyRole, updateProfile, uploadPublic } from '../lib/api'
import type { UserSession } from '../lib/api'
import { adminChangePassword, adminSetupPassword, adminUnlock, changePassword, compressImage } from '../lib/auth'
import { checkForUpdate, getCurrentAppVersion, openUpdateModal } from '../lib/update'
import { APP_VERSION, deviceLabel, errorMessage, formatDate, isBanned, jwtSessionId, timeAgo } from '../lib/utils'
import { Alert, Avatar, Badge, Button, Field, Input, Modal, PageHead, Switch } from '../components/ui'
import { getBgMusicOn, getTapSoundOn, setBgMusicOn, setTapSoundOn, applyBgMusic } from '../lib/sound'

export function SettingsPage() {
  const { session, profile, settings, refreshProfile, refreshSettings, logout } = useAuth()
  const { success, toast } = useToast()
  const navigate = useNavigate()

  const [sessions, setSessions] = useState<UserSession[] | null>(null)
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sessionBusy, setSessionBusy] = useState<string | null>(null)
  const currentSessionId = jwtSessionId(session?.access_token)

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true)
    try {
      setSessions(await mySessions())
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSessionsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void loadSessions()
  }, [loadSessions])

  const logoutSession = async (sessionId: string) => {
    setSessionBusy(sessionId)
    try {
      const n = await revokeMySession(sessionId)
      success(n > 0 ? 'Device logged out.' : 'That device was already logged out.')
      await loadSessions()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSessionBusy(null)
    }
  }

  const logoutOtherDevices = async () => {
    if (!currentSessionId) return
    setSessionBusy('others')
    try {
      const n = await revokeOtherSessions(currentSessionId)
      success(n > 0 ? `${n} other device${n === 1 ? '' : 's'} logged out.` : 'No other devices were logged in.')
      await loadSessions()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSessionBusy(null)
    }
  }

  const [name, setName] = useState(profile?.full_name ?? '')
  const [profileBusy, setProfileBusy] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)

  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [passBusy, setPassBusy] = useState(false)

  const [roleBusy, setRoleBusy] = useState<string | null>(null)
  const [legal, setLegal] = useState<'privacy' | 'terms' | null>(null)

  const [taps, setTaps] = useState(0)
  const [bgMusic, setBgMusic] = useState(getBgMusicOn())
  const [tapSound, setTapSound] = useState(getTapSoundOn())
  const [currentVersion, setCurrentVersion] = useState(APP_VERSION)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const tapTimer = useRef<number | null>(null)

  useEffect(() => {
    refreshSettings().catch(() => null)
    getCurrentAppVersion().then(setCurrentVersion).catch(() => {})
  }, [])

  const checkUpdates = async () => {
    setCheckingUpdate(true)
    try {
      const latestSettings = await getSettings()
      const status = await checkForUpdate(latestSettings)
      if (status.hasUpdate) {
        openUpdateModal(status)
      } else {
        success(`You are on the latest version (${status.current}).`)
      }
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setCheckingUpdate(false)
    }
  }

  const [adminOpen, setAdminOpen] = useState(false)
  const [adminPass, setAdminPass] = useState('')
  const [adminErr, setAdminErr] = useState('')
  const [adminBusy, setAdminBusy] = useState(false)
  const [setupMode, setSetupMode] = useState(false)
  const [setupToken, setSetupToken] = useState('')
  const [setupPass, setSetupPass] = useState('')
  const [setupPass2, setSetupPass2] = useState('')

  const [changeAdminOpen, setChangeAdminOpen] = useState(false)
  const [curAdminPass, setCurAdminPass] = useState('')
  const [nextAdminPass, setNextAdminPass] = useState('')

  const [logoutOpen, setLogoutOpen] = useState(false)

  const adminActive = Boolean(profile?.is_admin && profile?.admin_access)
  const banned = profile ? isBanned(profile.banned_until, profile.is_banned) : false

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
    if (name.trim().length < 2) return toast('Enter your name.', 'error')
    setProfileBusy(true)
    try {
      await updateProfile({ fullName: name.trim(), avatarUrl: profile.avatar_url })
      await refreshProfile()
      success('Profile updated.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setProfileBusy(false)
    }
  }

  const pickAvatar = async (file: File | null) => {
    if (!file || !profile) return
    setAvatarBusy(true)
    try {
      const img = await compressImage(file, 600, 0.85)
      const url = await uploadPublic('avatars', img, profile.id)
      await updateProfile({ fullName: name.trim() || profile.full_name || profile.username, avatarUrl: url })
      await refreshProfile()
      success('Avatar updated.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setAvatarBusy(false)
    }
  }

  const doChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPass.length < 8) return toast('New password must be at least 8 characters.', 'error')
    if (newPass !== confirmPass) return toast('Passwords do not match.', 'error')
    setPassBusy(true)
    try {
      await changePassword(newPass)
      success('Password changed.')
      setNewPass('')
      setConfirmPass('')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setPassBusy(false)
    }
  }

  const toggle = async (role: 'organiser' | 'checker' | 'admin', next: boolean) => {
    setRoleBusy(role)
    try {
      await toggleMyRole(role, next)
      await refreshProfile()
      success(`${role[0].toUpperCase()}${role.slice(1)} workspace ${next ? 'enabled' : 'disabled'}.`)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setRoleBusy(null)
    }
  }

  const tapLogo = () => {
    if (settings?.logo_tap_admin === false) { setTaps(0); return }
    if (tapTimer.current) window.clearTimeout(tapTimer.current)
    const next = taps + 1
    setTaps(next)
    tapTimer.current = window.setTimeout(() => setTaps(0), 3000)
    if (next >= 10) {
      setTaps(0)
      setAdminErr('')
      setAdminPass('')
      setSetupMode(false)
      setAdminOpen(true)
    }
  }

  const doAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    setAdminErr('')
    if (!adminPass) return setAdminErr('Enter the admin password.')
    setAdminBusy(true)
    try {
      await adminUnlock(adminPass)
      await refreshProfile()
      success('Admin panel unlocked.')
      setAdminOpen(false)
      navigate('/admin')
    } catch (err) {
      const msg = errorMessage(err)
      if (msg.toLowerCase().includes('not configured')) setSetupMode(true)
      setAdminErr(msg)
    } finally {
      setAdminBusy(false)
    }
  }

  const doAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault()
    setAdminErr('')
    if (setupPass.length < 10) return setAdminErr('Admin password must be at least 10 characters.')
    if (setupPass !== setupPass2) return setAdminErr('Passwords do not match.')
    if (!setupToken) return setAdminErr('Enter the setup token from Supabase secrets.')
    setAdminBusy(true)
    try {
      await adminSetupPassword(setupPass, setupToken)
      await refreshProfile()
      success('Admin password configured. You are now admin.')
      setAdminOpen(false)
      navigate('/admin')
    } catch (err) {
      setAdminErr(errorMessage(err))
    } finally {
      setAdminBusy(false)
    }
  }

  const doChangeAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!curAdminPass || nextAdminPass.length < 10) return toast('Enter current and a 10+ character new password.', 'error')
    try {
      await adminChangePassword(curAdminPass, nextAdminPass)
      success('Admin password changed.')
      setChangeAdminOpen(false)
      setCurAdminPass('')
      setNextAdminPass('')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  if (!profile) return null

  return (
    <div className="stack">
      <PageHead title="Settings" sub="Profile, security, roles and legal." />

      <div className="settings-grid">
        <section className="card profile-card">
          <div className="profile-top">
            <div className="avatar-edit">
              <Avatar name={profile.username} url={profile.avatar_url} size={74} />
              <label className="avatar-cam">
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickAvatar(e.target.files?.[0] ?? null)} />
                {avatarBusy ? <span className="spin-mini" /> : <Camera size={14} />}
              </label>
            </div>
            <div>
              <h2>@{profile.username}</h2>
              <span className="muted-note">Joined {formatDate(profile.created_at)}</span>
              <div className="profile-badges">
                <Badge tone="info">{profile.points} points</Badge>
                {profile.is_admin && profile.admin_access && <Badge tone="brand">Admin</Badge>}
                {profile.can_organise && <Badge tone="gold">Organiser</Badge>}
                {profile.can_check && <Badge tone="success">Checker</Badge>}
                {banned && <Badge tone="danger">Restricted</Badge>}
              </div>
            </div>
          </div>
      </section>

        <section className="card">
          <div className="card-head"><h2><User size={17} /> Personal details</h2></div>
          <form onSubmit={saveProfile} className="form">
            <Field label="Full name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={50} />
            </Field>
            <div className="form-two">
              <Field label="Email"><div className="readonly-field"><Mail size={15} /> {profile.email}</div></Field>
              <Field label="Mobile"><div className="readonly-field"><Phone size={15} /> {profile.phone}</div></Field>
            </div>
            <Button type="submit" size="sm" icon={Save} loading={profileBusy}>Save details</Button>
          </form>
          <p className="small-copy">Username, email and phone cannot be changed from the app. Contact support if they are wrong.</p>
        </section>

        <section className="card">
          <div className="card-head"><h2><LockKeyhole size={17} /> Change password</h2></div>
          <form onSubmit={doChangePassword} className="form">
            <div className="form-two">
              <Field label="New password"><Input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="Min 8 characters" autoComplete="new-password" /></Field>
              <Field label="Confirm password"><Input type="password" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} placeholder="Repeat password" autoComplete="new-password" /></Field>
            </div>
            <Button type="submit" size="sm" variant="outline" loading={passBusy}>Update password</Button>
          </form>
          <p className="small-copy">Changing your password logs out your account on all other devices.</p>
        </section>

        <section className="card">
          <div className="card-head">
            <h2><MonitorSmartphone size={17} /> Logged-in devices</h2>
            {sessions && sessions.length > 0 && <Badge tone="info">{sessions.length} active</Badge>}
          </div>
          <p className="small-copy">Devices currently signed in to your account. Log out any device you do not recognise.</p>
          {sessionsLoading && !sessions ? (
            <p className="small-copy">Loading devices…</p>
          ) : !sessions || sessions.length === 0 ? (
            <p className="small-copy">No active devices found.</p>
          ) : (
            <div className="session-list">
              {sessions.map((s) => {
                const isCurrent = Boolean(currentSessionId && s.session_id === currentSessionId)
                return (
                  <div className="session-row" key={s.session_id}>
                    <span className={`session-icon ${isCurrent ? 'current' : ''}`}>
                      <Smartphone size={17} />
                    </span>
                    <div className="session-main">
                      <b>
                        {deviceLabel(s.device)}
                        {isCurrent && <Badge tone="success">This device</Badge>}
                      </b>
                      <small>Signed in {timeAgo(s.created_at)} · Last active {timeAgo(s.last_active)}</small>
                      {profile?.is_admin && s.ip && <small>IP address: {s.ip}</small>}
                    </div>
                    {!isCurrent && (
                      <Button
                        size="sm"
                        variant="outline"
                        icon={LogOut}
                        loading={sessionBusy === s.session_id}
                        disabled={sessionBusy !== null && sessionBusy !== s.session_id}
                        onClick={() => logoutSession(s.session_id)}
                      >
                        Log out
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          {currentSessionId && sessions && sessions.length > 1 && (
            <div className="role-actions" style={{ marginTop: 4 }}>
              <Button
                size="sm"
                variant="danger"
                icon={LogOut}
                loading={sessionBusy === 'others'}
                disabled={sessionBusy !== null && sessionBusy !== 'others'}
                onClick={logoutOtherDevices}
              >
                Log out all other devices
              </Button>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2><ShieldCheck size={17} /> Role workspaces</h2></div>
          <p className="small-copy">Admin grants a role. You control whether it is switched on for this account.</p>

          <div className="role-row">
            <span className="role-icon orange"><Store size={17} /></span>
            <div><b>Organiser</b><small>{profile.can_organise ? 'Granted — create and manage tournaments' : 'Not granted. Ask admin from Support.'}</small></div>
            {profile.can_organise ? (
              <Switch checked={profile.organise_on} onChange={(v) => toggle('organiser', v)} disabled={roleBusy === 'organiser' || banned} label="Organiser tools" />
            ) : (
              <Link to="/app/support" className="badge badge-muted">Request</Link>
            )}
          </div>

          <div className="role-row">
            <span className="role-icon green"><ShieldCheck size={17} /></span>
            <div><b>Scam checker</b><small>{profile.can_check ? 'Granted — verify winner proof' : 'Not granted. Ask admin from Support.'}</small></div>
            {profile.can_check ? (
              <Switch checked={profile.check_on} onChange={(v) => toggle('checker', v)} disabled={roleBusy === 'checker' || banned} label="Checker tools" />
            ) : (
              <Link to="/app/support" className="badge badge-muted">Request</Link>
            )}
          </div>

          <div className="role-row">
            <span className="role-icon purple"><UserCog size={17} /></span>
            <div><b>Admin</b><small>{profile.is_admin ? 'Admin unlocked — password protected' : 'Hidden access. Not available.'}</small></div>
            {profile.is_admin ? (
              <Switch checked={profile.admin_access} onChange={(v) => toggle('admin', v)} disabled={roleBusy === 'admin' || banned} label="Admin tools" />
            ) : (
              <Badge tone="muted"><LockKeyhole size={11} /> Locked</Badge>
            )}
          </div>

          {adminActive && (
            <div className="role-actions">
              <Link to="/admin" className="btn btn-primary btn-sm"><Unlock size={15} /> Open admin panel</Link>
              <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => setChangeAdminOpen(true)}>Change admin password</Button>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2><Megaphone size={17} /> Sound settings</h2></div>
          <p className="small-copy">Turn app music and tap sound on or off.</p>
          <div className="role-row">
            <span className="role-icon blue"><Megaphone size={17} /></span>
            <div><b>Background music</b><small>Plays app background music</small></div>
            <Switch checked={bgMusic} onChange={(v) => { setBgMusic(v); setBgMusicOn(v); if (v) void applyBgMusic() }} label="Background music" />
          </div>
          <div className="role-row">
            <span className="role-icon green"><BadgeCheck size={17} /></span>
            <div><b>Tap sound</b><small>Sound on button taps</small></div>
            <Switch checked={tapSound} onChange={(v) => { setTapSound(v); setTapSoundOn(v) }} label="Tap sound" />
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2><SettingsIcon size={17} /> App & legal</h2></div>
          <div className="settings-list">
            <button onClick={() => setLegal('privacy')}><span><FileText size={16} /> Privacy Policy</span><ChevronRight size={16} /></button>
            <button onClick={() => setLegal('terms')}><span><FileText size={16} /> Terms of Use</span><ChevronRight size={16} /></button>
            <Link to="/app/support"><span><LifeBuoy size={16} /> Support & complaints</span><ChevronRight size={16} /></Link>
            <button type="button" onClick={() => void checkUpdates()} disabled={checkingUpdate}>
              <span><RefreshCw size={16} className={checkingUpdate ? 'spin' : undefined} /> {checkingUpdate ? 'Checking for updates…' : 'Check for updates'}</span>
              <ChevronRight size={16} />
            </button>
            <div className="settings-static"><span><Smartphone size={16} /> App version</span><b>{currentVersion || settings?.app_version || '1.0.0'}</b></div>
            <div className="settings-static"><span><BadgeCheck size={16} /> Account status</span><b>{banned ? 'Restricted' : 'Active'}</b></div>
          </div>
        </section>

        <section className="card security-card">
          <div className="security-logo" style={{position:'relative'}}>
            <img src="/logo.png" alt="Apka Tournament" />
            {settings?.logo_tap_admin !== false && taps > 0 && taps < 10 && <span className="tap-count">{taps}/10</span>}
            {settings?.logo_tap_admin === false ? (
              <div
                style={{position:'absolute', inset:0, cursor:'not-allowed'}}
                aria-hidden="true"
              />
            ) : (
              <div
                style={{position:'absolute', inset:0, cursor:'pointer'}}
                onClick={tapLogo}
                role="button"
                aria-label="Tap 10 times to open admin access"
                title="Tap 10 times for admin access"
              />
            )}
          </div>
          <div>
            <h3>Secured by Apka Tournament</h3>
            <p>Your account and wallet are protected.</p>
            <div className="security-tags">
              <span><ShieldCheck size={12} /> RLS</span>
              <span><LockKeyhole size={12} /> PBKDF2</span>
              <span><Trophy size={12} /> Audited</span>
            </div>
          </div>
        </section>

        <section className="card danger-zone">
          <div>
            <h3><LogOut size={17} /> Sign out</h3>
            <p>You will need your username and password to get back in.</p>
          </div>
          <Button variant="danger" size="sm" onClick={() => setLogoutOpen(true)}>Log out</Button>
        </section>
      </div>

      <Modal
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        title={setupMode ? 'One-time admin setup' : 'Admin access'}
        sub={setupMode ? 'Configure the admin password once.' : 'Only 3 attempts are allowed per day.'}
        size="sm"
        footer={null}
      >
        {setupMode ? (
          <form onSubmit={doAdminSetup} className="form">
            {adminErr && <Alert tone="danger">{adminErr}</Alert>}
            <Alert tone="info">Use the <code>ADMIN_SETUP_TOKEN</code> secret you set in Supabase. This works once.</Alert>
            <Field label="Setup token"><Input value={setupToken} onChange={(e) => setSetupToken(e.target.value)} placeholder="Setup secret" /></Field>
            <Field label="New admin password"><Input type="password" value={setupPass} onChange={(e) => setSetupPass(e.target.value)} placeholder="Min 10 characters" autoComplete="new-password" /></Field>
            <Field label="Confirm admin password"><Input type="password" value={setupPass2} onChange={(e) => setSetupPass2(e.target.value)} placeholder="Repeat" autoComplete="new-password" /></Field>
            <Button type="submit" block loading={adminBusy} icon={KeyRound}>Configure admin</Button>
            <button type="button" className="text-link center" onClick={() => { setSetupMode(false); setAdminErr('') }}>Back to unlock</button>
          </form>
        ) : (
          <form onSubmit={doAdminUnlock} className="form">
            {adminErr && <Alert tone="danger">{adminErr}</Alert>}
            <Alert tone="warn">Wrong attempts are logged. {profile.is_admin ? 'Admin access is already unlocked on this account.' : 'Enter the admin password to activate the panel.'}</Alert>
            <Field label="Admin password">
              <Input type="password" value={adminPass} onChange={(e) => setAdminPass(e.target.value)} placeholder="Admin password" autoComplete="current-password" />
            </Field>
            <Button type="submit" block loading={adminBusy} icon={Unlock}>Unlock admin panel</Button>
            <button type="button" className="text-link center" onClick={() => setSetupMode(true)}>First-time setup</button>
          </form>
        )}
      </Modal>

      <Modal
        open={changeAdminOpen}
        onClose={() => setChangeAdminOpen(false)}
        title="Change admin password"
        size="sm"
        footer={null}
      >
        <form onSubmit={doChangeAdminPassword} className="form">
          <Field label="Current admin password"><Input type="password" value={curAdminPass} onChange={(e) => setCurAdminPass(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="New admin password" hint="Min 10 characters"><Input type="password" value={nextAdminPass} onChange={(e) => setNextAdminPass(e.target.value)} autoComplete="new-password" /></Field>
          <Button type="submit" block icon={KeyRound}>Update admin password</Button>
        </form>
      </Modal>

      <Modal
        open={legal !== null}
        onClose={() => setLegal(null)}
        title={legal === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}
        size="lg"
        footer={<Button onClick={() => setLegal(null)}>Close</Button>}
      >
        <div className="legal-scroll"><pre>{legal === 'privacy' ? (settings?.privacy_policy || 'Not set') : (settings?.terms || 'Not set')}</pre></div>
      </Modal>

      <Modal
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        title="Log out?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogoutOpen(false)}>Stay</Button>
            <Button variant="danger" onClick={async () => { await logout(); navigate('/login') }}>Log out</Button>
          </>
        }
      >
        <p className="modal-copy">Your wallet stays safe. Log back in with your username, mobile or email.</p>
      </Modal>
    </div>
  )
}
