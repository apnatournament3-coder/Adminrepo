import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Ban,
  Check,
  ChevronRight,
  CircleDollarSign,
  Gamepad2,
  LogOut,
  MonitorSmartphone,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Store,
  Trash2,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminSetUserPassword } from '../../lib/auth'
import {
  adminAddWanted,
  adminAdjustBalance,
  adminAdjustPoints,
  adminAdjustStrikes,
  adminBanUser,
  adminGetWanted,
  adminRemoveWanted,
  adminRevokeUserSessions,
  adminSearchUsers,
  adminSetRole,
  adminSetTournamentPasswordPermission,
  adminSetCustomSplitsPermission,
  adminSetUserTournamentCreate,
  adminUserDetail,
  adminUserSessions,
  adminDeleteWalletTxn,
} from '../../lib/api'
import type { AdminUserRow } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Empty,
  Field,
  Input,
  Modal,
  PageHead,
  Select,
  Spinner,
} from '../../components/ui'
import { TxnRow } from '../../components/TxnRow'
import { banLabel, deviceLabel, errorMessage, formatDate, formatINR, isBanned, timeAgo } from '../../lib/utils'

export function AdminUsers() {
  const { profile: me } = useAuth()
  const { toast, success } = useToast()
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const [adjustAmount, setAdjustAmount] = useState('')
  const [adjustNote, setAdjustNote] = useState('')
  const [pointsDelta, setPointsDelta] = useState('')
  const [pointsReason, setPointsReason] = useState('')
  const [strikeDelta, setStrikeDelta] = useState('')
  const [strikeReason, setStrikeReason] = useState('')
  const [banDuration, setBanDuration] = useState<'24h' | '7d' | '1m' | '1y' | 'permanent' | 'lift'>('24h')
  const [banReason, setBanReason] = useState('')
  const [wantedReason, setWantedReason] = useState('')
  const [newUserPassword, setNewUserPassword] = useState('')

  const { data: rows, loading, error, reload } = useAsync(() => adminSearchUsers(term), [term])
  const wanted = useAsync(() => adminGetWanted(), [])
  const detail = useAsync(async () => (selectedId ? adminUserDetail(selectedId) : null), [selectedId])
  const sessions = useAsync(async () => (selectedId ? adminUserSessions(selectedId) : null), [selectedId])

  const wantedMap = useMemo(
    () => new Map((wanted.data ?? []).map((w) => [w.user_id, w])),
    [wanted.data],
  )

  useEffect(() => {
    setAdjustAmount('')
    setAdjustNote('')
    setPointsDelta('')
    setPointsReason('')
    setStrikeDelta('')
    setStrikeReason('')
    setBanReason('')
    setWantedReason('')
    setNewUserPassword('')
    setBanDuration('24h')
  }, [selectedId])

  const refreshAll = async () => {
    await Promise.all([reload(), detail.reload(), wanted.reload(), sessions.reload()])
  }

  const run = async (key: string, fn: () => Promise<unknown>, message: string) => {
    setBusy(key)
    try {
      await fn()
      success(message)
      await refreshAll()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const user = detail.data?.profile
  const wallet = detail.data?.wallet
  const isSelf = user?.id === me?.id
  const onWanted = user ? wantedMap.has(user.id) : false

  return (
    <div className="stack">
      <PageHead
        title="Users & roles"
        sub="Search every account, manage roles, balances, restrictions and the wanted list."
        right={<Badge tone="info"><Users size={12} /> {rows?.length ?? 0} shown</Badge>}
      />

      <div className="admin-search">
        <form
          className="search-wrap"
          onSubmit={(e) => {
            e.preventDefault()
            setTerm(search.trim())
          }}
        >
          <Search size={17} />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search username, name, email or phone…"
            aria-label="Search users"
          />
          <button type="submit" className="btn btn-primary btn-sm">Search</button>
        </form>
        {term && <button className="text-link" onClick={() => { setTerm(''); setSearch('') }}>Clear search</button>}
      </div>

      {error && <Alert tone="danger" title="User search failed">{error}</Alert>}

      <div className="admin-users-layout">
        <section className="card admin-user-list">
          <div className="card-head"><h2>Accounts</h2><span className="muted-note">Newest first</span></div>
          {loading ? (
            <Spinner label="Searching accounts" />
          ) : !rows || rows.length === 0 ? (
            <Empty icon={Users} title="No accounts found" text="Try a different username, phone, email or name." />
          ) : (
            <div className="user-rows">
              {rows.map((row: AdminUserRow) => {
                const p = row.profile
                const banned = isBanned(p.banned_until, p.is_banned)
                return (
                  <button
                    key={p.id}
                    className={`user-row ${selectedId === p.id ? 'active' : ''}`}
                    onClick={() => setSelectedId(p.id)}
                  >
                    <Avatar name={p.username} url={p.avatar_url} size={38} />
                    <div className="user-row-main">
                      <b>@{p.username}</b>
                      <small>{p.full_name || p.email} · {p.phone}</small>
                      <span className="user-tags">
                        {p.is_admin && <Badge tone="brand">Admin</Badge>}
                        {p.can_organise && <Badge tone="gold">Organiser</Badge>}
                        {p.can_check && <Badge tone="success">Checker</Badge>}
                        {banned && <Badge tone="danger">Banned</Badge>}
                        {wantedMap.has(p.id) && <Badge tone="warn">Wanted</Badge>}
                      </span>
                    </div>
                    <div className="user-row-money">
                      <b>{formatINR(row.balance)}</b>
                      <small>{row.joined} joins</small>
                    </div>
                    <ChevronRight size={16} />
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <aside className="admin-user-side">
          <section className="card">
            <div className="card-head"><h2><ShieldAlert size={17} /> Wanted list</h2><Badge tone="warn">{wanted.data?.length ?? 0}</Badge></div>
            {wanted.data?.length ? (
              <div className="mini-wanted">
                {wanted.data.slice(0, 5).map((w) => (
                  <div key={w.user_id}>
                    <span><Ban size={13} /> @{w.username ?? w.user_id.slice(0, 6)}</span>
                    <small>{w.reason}</small>
                  </div>
                ))}
                <Link to="/admin/wanted" className="text-link">Open wanted list</Link>
              </div>
            ) : (
              <p className="small-copy">No flagged accounts. Add repeat fake-UTR or proof abusers from a user profile.</p>
            )}
          </section>
          <section className="card">
            <div className="card-head"><h2><UserCog size={17} /> Role policy</h2></div>
            <ul className="side-list">
              <li><span>Organiser</span><b>Admin grant</b></li>
              <li><span>Checker</span><b>Admin grant</b></li>
              <li><span>Admin</span><b>Password gate</b></li>
              <li><span>3 strikes</span><b>Auto revoke</b></li>
            </ul>
            <p className="small-copy">You can grant or remove roles at any time. The user still has to switch the workspace on in Settings.</p>
          </section>
        </aside>
      </div>

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={user ? `@${user.username}` : 'User detail'}
        sub={user ? `${user.full_name || 'No name'} · joined ${formatDate(user.created_at)}` : 'Loading account…'}
        size="lg"
      >
        {detail.loading || !user || !wallet ? (
          <Spinner label="Loading server-side detail" />
        ) : (
          <div className="user-detail">
            <div className="user-detail-top">
              <Avatar name={user.username} url={user.avatar_url} size={58} />
              <div className="user-detail-top-info">
                <h3>@{user.username}</h3>
                <p className="user-detail-contact">{user.email}</p>
                <p className="user-detail-contact">{user.phone}</p>
                <div className="profile-badges">
                  <Badge tone="info">{user.points} points</Badge>
                  <Badge tone={user.strikes ? 'warn' : 'muted'}>{user.strikes} strikes</Badge>
                  {user.is_admin && <Badge tone="brand">Admin</Badge>}
                  {user.can_organise && <Badge tone="gold">Organiser</Badge>}
                  {user.can_check && <Badge tone="success">Checker</Badge>}
                  {isBanned(user.banned_until, user.is_banned) && (
                    <Badge tone="danger">Banned · {banLabel(user.banned_until)}</Badge>
                  )}
                </div>
              </div>
              <div className="user-detail-money-box">
                <span className="udm-label">Available</span>
                <b className="udm-value">{formatINR(wallet.balance)}</b>
                <small className="udm-locked">Locked {formatINR(wallet.locked)}</small>
              </div>
            </div>

            <div className="detail-section">
              <h4>User info</h4>
              <div className="user-info-grid">
                <div><span>Username</span><b>@{user.username}</b></div>
                <div><span>Email</span><b className="break-any">{user.email}</b></div>
                <div><span>Phone number</span><b>{user.phone || '—'}</b></div>
                <div><span>Full name</span><b>{user.full_name || '—'}</b></div>
                <div><span>Password</span><b>Not viewable (hidden). Use “Set password (admin)” below to set a new password.</b></div>
              </div>
            </div>

            <div className="user-stat-grid">
              <div><span>Joined</span><b>{detail.data?.stats.tournaments_joined}</b></div>
              <div><span>Organised</span><b>{detail.data?.stats.tournaments_organised}</b></div>
              <div><span>Won</span><b>{detail.data?.stats.tournaments_won}</b></div>
              <div><span>Checks done</span><b>{detail.data?.stats.checks_done}</b></div>
              <div><span>Deposits</span><b>{formatINR(detail.data?.stats.deposits_total)}</b></div>
              <div><span>Withdrawals</span><b>{formatINR(detail.data?.stats.withdrawals_total)}</b></div>
            </div>

            <div className="detail-section">
              <h4><ShieldCheck size={15} /> Roles</h4>
              <div className="role-manage">
                {([
                  { key: 'organiser' as const, label: 'Organiser', icon: Store, on: user.can_organise },
                  { key: 'checker' as const, label: 'Scam checker', icon: ShieldCheck, on: user.can_check },
                  { key: 'admin' as const, label: 'Admin', icon: UserCog, on: user.is_admin },
                ]).map((role) => (
                  <div className="role-manage-row" key={role.key}>
                    <role.icon size={16} />
                    <span>{role.label}</span>
                    <Badge tone={role.on ? 'success' : 'muted'}>{role.on ? 'Granted' : 'Not granted'}</Badge>
                    <Button
                      size="sm"
                      variant={role.on ? 'danger' : 'outline'}
                      loading={busy === role.key}
                      disabled={isSelf && role.on}
                      onClick={() =>
                        run(
                          role.key,
                          () => adminSetRole(user.id, role.key, !role.on),
                          `${role.label} ${role.on ? 'removed' : 'granted'} for @${user.username}.`,
                        )
                      }
                    >
                      {role.on ? 'Remove' : 'Grant'}
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="detail-section">
              <h4>Permissions</h4>
              <div className="role-manage-row">
                <span>Tournament join password</span>
                <Badge tone={user.can_set_tournament_password ? 'success' : 'muted'}>{user.can_set_tournament_password ? 'Allowed' : 'Not allowed'}</Badge>
                <Button
                  size="sm"
                  variant={user.can_set_tournament_password ? 'danger' : 'outline'}
                  loading={busy === 'tpass'}
                  onClick={() =>
                    run(
                      'tpass',
                      () => adminSetTournamentPasswordPermission(user.id, !user.can_set_tournament_password),
                      user.can_set_tournament_password ? 'Tournament password permission removed.' : 'Tournament password permission granted.',
                    )
                  }
                >
                  {user.can_set_tournament_password ? 'Remove' : 'Grant'}
                </Button>
              </div>
              <div className="role-manage-row">
                <span>Custom prize splits</span>
                <Badge tone={user.can_set_custom_splits ? 'success' : 'muted'}>{user.can_set_custom_splits ? 'Allowed' : 'Not allowed'}</Badge>
                <Button
                  size="sm"
                  variant={user.can_set_custom_splits ? 'danger' : 'outline'}
                  loading={busy === 'csplits'}
                  onClick={() =>
                    run(
                      'csplits',
                      () => adminSetCustomSplitsPermission(user.id, !user.can_set_custom_splits),
                      user.can_set_custom_splits ? 'Custom splits permission removed.' : 'Custom splits permission granted.',
                    )
                  }
                >
                  {user.can_set_custom_splits ? 'Remove' : 'Grant'}
                </Button>
              </div>
              <div className="role-manage-row">
                <span>Create paid tournaments (user)</span>
                <Badge tone={user.can_create_user_tournaments ? 'success' : 'muted'}>{user.can_create_user_tournaments ? 'Allowed' : 'Not allowed'}</Badge>
                <Button
                  size="sm"
                  variant={user.can_create_user_tournaments ? 'danger' : 'outline'}
                  loading={busy === 'utcreate'}
                  onClick={() =>
                    run(
                      'utcreate',
                      () => adminSetUserTournamentCreate(user.id, !user.can_create_user_tournaments),
                      user.can_create_user_tournaments ? 'Paid tournament create removed.' : 'Paid tournament create granted.',
                    )
                  }
                >
                  {user.can_create_user_tournaments ? 'Remove' : 'Grant'}
                </Button>
              </div>
            </div>

            <div className="detail-two">
              <div className="detail-section">
                <h4><CircleDollarSign size={15} /> Adjust balance</h4>
                <div className="form">
                  <Field label="Amount" hint="Positive adds, negative deducts. Max ₹100,000.">
                    <Input type="number" value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} placeholder="e.g. 100 or -50" />
                  </Field>
                  <Field label="Reason">
                    <Input value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder="e.g. refund for cancelled match" maxLength={200} />
                  </Field>
                  <Button
                    size="sm"
                    icon={Check}
                    loading={busy === 'adjust'}
                    disabled={isSelf}
                    onClick={() => {
                      const amount = Number(adjustAmount)
                      if (!Number.isFinite(amount) || amount === 0) return toast('Enter a non-zero amount.', 'error')
                      if (adjustNote.trim().length < 3) return toast('Give a clear reason (at least 3 characters).', 'error')
                      void run('adjust', () => adminAdjustBalance(user.id, amount, adjustNote.trim()), 'Balance adjusted and logged.')
                    }}
                  >
                    Apply adjustment
                  </Button>
                  {isSelf && <p className="small-copy">You cannot adjust your own wallet.</p>}
                </div>
              </div>
              <div className="detail-section">
                <h4>Adjust points</h4>
                <div className="form">
                  <Field label="Points (delta)" hint="Positive adds, negative subtracts.">
                    <Input type="number" value={pointsDelta} onChange={(e) => setPointsDelta(e.target.value)} placeholder="e.g. 10 or -5" />
                  </Field>
                  <Field label="Reason">
                    <Input value={pointsReason} onChange={(e) => setPointsReason(e.target.value)} placeholder="Reason for points change" maxLength={200} />
                  </Field>
                  <Button
                    size="sm"
                    loading={busy === 'points'}
                    disabled={isSelf}
                    onClick={() => {
                      const delta = Number(pointsDelta)
                      if (!Number.isInteger(delta) || delta === 0) return toast('Enter a non-zero whole number of points.', 'error')
                      if (pointsReason.trim().length < 3) return toast('Give a clear reason (at least 3 characters).', 'error')
                      void run('points', () => adminAdjustPoints(user.id, delta, pointsReason.trim()), 'Points adjusted.')
                    }}
                  >
                    Apply points change
                  </Button>
                </div>
              </div>

              <div className="detail-section">
                <h4>Adjust strikes</h4>
                <div className="form">
                  <Field label="Strikes (delta)" hint="Positive adds strikes, negative removes (e.g. 1 or -1).">
                    <Input type="number" value={strikeDelta} onChange={(e) => setStrikeDelta(e.target.value)} placeholder="e.g. 1 or -1" />
                  </Field>
                  <Field label="Reason">
                    <Input value={strikeReason} onChange={(e) => setStrikeReason(e.target.value)} placeholder="Reason for strike change" maxLength={200} />
                  </Field>
                  <Button
                    size="sm"
                    loading={busy === 'strikes'}
                    disabled={isSelf}
                    onClick={() => {
                      const delta = Number(strikeDelta)
                      if (!Number.isInteger(delta) || delta === 0 || delta < -10 || delta > 10) {
                        return toast('Enter a strike change between -10 and +10 (not zero).', 'error')
                      }
                      void run('strikes', () => adminAdjustStrikes(user.id, delta, strikeReason.trim()), 'Strikes updated.')
                    }}
                  >
                    Apply strikes change
                  </Button>
                </div>
              </div>

              <div className="detail-section">
                <h4><Ban size={15} /> Restriction</h4>
                <div className="form">
                  {isBanned(user.banned_until, user.is_banned) && (
                    <Alert tone="warn" title="Currently restricted">
                      {user.ban_reason || 'No reason recorded.'} · {banLabel(user.banned_until)}. Choose “Lift existing ban” to restore access.
                    </Alert>
                  )}
                  <Field label="Duration">
                    <Select value={banDuration} onChange={(e) => setBanDuration(e.target.value as typeof banDuration)}>
                      <option value="24h">24 hours</option>
                      <option value="7d">7 days</option>
                      <option value="1m">1 month</option>
                      <option value="1y">1 year</option>
                      <option value="permanent">Permanent</option>
                      <option value="lift">Lift existing ban</option>
                    </Select>
                  </Field>
                  {banDuration !== 'lift' && (
                    <Field label="Reason">
                      <Input value={banReason} onChange={(e) => setBanReason(e.target.value)} placeholder="Reason shown to the user" maxLength={200} />
                    </Field>
                  )}
                  <Button
                    size="sm"
                    variant={banDuration === 'lift' ? 'outline' : 'danger'}
                    icon={banDuration === 'lift' ? Check : Ban}
                    loading={busy === 'ban'}
                    disabled={isSelf}
                    onClick={() => {
                      if (banDuration !== 'lift' && banReason.trim().length < 3) {
                        return toast('Give a clear ban reason (at least 3 characters).', 'error')
                      }
                      void run(
                        'ban',
                        () => adminBanUser(user.id, banDuration, banDuration === 'lift' ? 'lift' : banReason.trim()),
                        banDuration === 'lift' ? 'Restriction lifted.' : 'User restricted and notified.',
                      )
                    }}
                  >
                    {banDuration === 'lift' ? 'Lift ban' : 'Apply ban'}
                  </Button>
                </div>
              </div>

              <div className="detail-section">
                <h4>Set password (admin)</h4>
                <div className="form">
                  <Field label="New password" hint="Min 6 characters. User can log in with this after you set it.">
                    <Input type="text" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} placeholder="Enter new password" maxLength={72} />
                  </Field>
                  <Button
                    size="sm"
                    loading={busy === 'setpw'}
                    disabled={isSelf || newUserPassword.length < 6}
                    onClick={() =>
                      run(
                        'setpw',
                        () => adminSetUserPassword(user.id, newUserPassword),
                        'Password updated. All of this user\'s devices were logged out.',
                      )
                    }
                  >
                    Set new password
                  </Button>
                  {isSelf && <p className="small-copy">You cannot change your own password from here.</p>}
                </div>
              </div>
            </div>

            <div className="detail-section">
              <h4><MonitorSmartphone size={15} /> Devices & IP addresses</h4>
              {sessions.loading && !sessions.data ? (
                <p className="small-copy">Loading devices…</p>
              ) : sessions.error ? (
                <Alert tone="danger">{sessions.error}</Alert>
              ) : !sessions.data || sessions.data.length === 0 ? (
                <p className="small-copy">No active devices or sessions.</p>
              ) : (
                <div className="session-list">
                  {sessions.data.map((s) => (
                    <div className="session-row" key={s.session_id}>
                      <span className="session-icon"><MonitorSmartphone size={17} /></span>
                      <div className="session-main">
                        <b>{deviceLabel(s.device)}</b>
                        <small>IP address: {s.ip || 'Not recorded'}</small>
                        <small>Signed in {timeAgo(s.created_at)} · Last active {timeAgo(s.last_active)}</small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="role-actions">
                <Button
                  size="sm"
                  variant="outline"
                  icon={LogOut}
                  loading={busy === 'sessions'}
                  disabled={isSelf || !sessions.data?.length}
                  onClick={() =>
                    run('sessions', () => adminRevokeUserSessions(user.id), 'All devices logged out for this user.')
                  }
                >
                  Log out all devices
                </Button>
                {isSelf && <p className="small-copy">Manage your own devices from Settings.</p>}
              </div>
            </div>

            <div className="detail-section">
              <h4><ShieldX size={15} /> Wanted list</h4>
              {onWanted ? (
                <div className="wanted-current">
                  <div>
                    <b>Flagged account</b>
                    <span>{wantedMap.get(user.id)?.reason}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={Trash2}
                    loading={busy === 'wanted'}
                    onClick={() => run('wanted', () => adminRemoveWanted(user.id), 'Removed from wanted list.')}
                  >
                    Remove
                  </Button>
                </div>
              ) : (
                <div className="wanted-add">
                  <Input value={wantedReason} onChange={(e) => setWantedReason(e.target.value)} placeholder="Reason (fake UTR, fake proof, abuse…)" maxLength={200} />
                  <Button
                    size="sm"
                    variant="outline"
                    icon={ShieldAlert}
                    loading={busy === 'wanted'}
                    onClick={() => run('wanted', () => adminAddWanted(user.id, wantedReason.trim()), 'Added to wanted list.')}
                  >
                    Flag account
                  </Button>
                </div>
              )}
            </div>

            <div className="detail-section">
              <h4><Wallet size={15} /> Recent wallet movements</h4>
              {detail.data?.transactions.length ? (
                <div className="txn-list compact">
                  {detail.data.transactions.slice(0, 12).map((tx) => (
                    <div key={tx.id}>
                      <TxnRow txn={tx} />
                      {['admin_adjust','bonus','penalty','manual_credit','manual_debit'].includes(String((tx as any).kind)) && (
                        <div style={{ display:'flex', justifyContent:'flex-end', marginTop: 4 }}>
                          <Button size="sm" variant="danger" onClick={async () => {
                            if (!confirm('Delete this admin/manual wallet entry and reverse its balance effect?')) return
                            try { await adminDeleteWalletTxn(Number((tx as any).id)); success('Wallet entry deleted.'); await detail.reload() } catch (err) { toast(errorMessage(err), 'error') }
                          }}>Delete entry</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="small-copy">No wallet movements yet.</p>
              )}
              <Link to="/admin/audit" className="text-link">Full audit trail</Link>
            </div>

            <div className="detail-section">
              <h4><Gamepad2 size={15} /> Tournaments</h4>
              {detail.data?.tournaments.length ? (
                <div className="mini-tournaments">
                  {detail.data.tournaments.slice(0, 8).map((t) => (
                    <Link key={t.id} to={`/app/tournaments/${t.id}`}>
                      <span>{t.title}</span>
                      <Badge tone="muted">{t.status.replace('_', ' ')}</Badge>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="small-copy">No tournaments joined or organised.</p>
              )}
            </div>

            <div className="modal-actions-end">
              <Button variant="ghost" onClick={() => setSelectedId(null)}><X size={15} /> Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
