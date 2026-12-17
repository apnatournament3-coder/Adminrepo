import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  Clock,
  ExternalLink,
  FileWarning,
  ImageIcon,
  PlayCircle,
  Search,
  ShieldCheck,
  Ticket,
  Trophy,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import {
  adminDeleteTournament,
  adminResolveDispute,
  adminSetTournamentPrivate,
  cancelTournament,
  getParticipants,
  getPayouts,
  getTournamentJoinPassword,
  getTournaments,
  mediaUrl,
  verifyTournament,
} from '../../lib/api'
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
  StatusBadge,
  Tabs,
  Textarea,
} from '../../components/ui'
import { cn, errorMessage, formatDateTime, formatINR, gameTone, statusMeta } from '../../lib/utils'
import type { Tournament } from '../../lib/types'

type Tab = 'all' | 'active' | 'verify' | 'disputed' | 'completed' | 'cancelled'

export function AdminTournaments() {
  const { profile, settings } = useAuth()
  const { toast, success } = useToast()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Tournament | null>(null)
  const [shotUrl, setShotUrl] = useState<string | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteTxns, setDeleteTxns] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)

  const { data, loading, error, reload } = useAsync(() => getTournaments({ limit: 300, includePrivate: true }), [])
  const detail = useAsync(async () => {
    if (!selected) return null
    const [participants, payouts, joinPassword] = await Promise.all([
      getParticipants(selected.id).catch(() => []),
      getPayouts(selected.id).catch(() => []),
      getTournamentJoinPassword(selected.id).catch(() => null),
    ])
    return { participants, payouts, joinPassword }
  }, [selected?.id])

  useEffect(() => {
    const focus = params.get('focus')
    if (focus && data) {
      const match = data.find((t) => t.id === focus)
      if (match) setSelected(match)
    }
  }, [params, data])

  useEffect(() => {
    setShotUrl(null)
    setVideoUrl(null)
    setReason('')
    if (selected?.proof_screenshot_url) {
      mediaUrl(selected.proof_screenshot_url, 'proofs').then(setShotUrl).catch(() => setShotUrl(null))
    }
    if (selected?.proof_video_url) {
      mediaUrl(selected.proof_video_url, 'videos').then(setVideoUrl).catch(() => setVideoUrl(null))
    }
  }, [selected?.id])

  const filtered = useMemo(() => {
    return (data ?? []).filter((t) => {
      if (search && !`${t.title} ${t.organiser?.username} ${t.game?.name} ${t.mode}`.toLowerCase().includes(search.toLowerCase())) return false
      switch (tab) {
        case 'active':
          return ['upcoming', 'full', 'live'].includes(t.status)
        case 'verify':
          return t.status === 'awaiting_verification'
        case 'disputed':
          return t.status === 'disputed'
        case 'completed':
          return t.status === 'completed'
        case 'cancelled':
          return t.status === 'cancelled'
        default:
          return true
      }
    })
  }, [data, tab, search])

  const counts = useMemo(() => {
    const list = data ?? []
    return {
      all: list.length,
      active: list.filter((t) => ['upcoming', 'full', 'live'].includes(t.status)).length,
      verify: list.filter((t) => t.status === 'awaiting_verification').length,
      disputed: list.filter((t) => t.status === 'disputed').length,
      completed: list.filter((t) => t.status === 'completed').length,
      cancelled: list.filter((t) => t.status === 'cancelled').length,
    }
  }, [data])

  const refreshAll = async () => {
    const fresh = await getTournaments({ limit: 300, includePrivate: true })
    await reload()
    if (selected) setSelected(fresh.find((t) => t.id === selected.id) ?? null)
    await detail.reload()
  }

  const run = async (key: string, fn: () => Promise<unknown>, message: string) => {
    setBusy(key)
    try {
      await fn()
      success(message)
      setRejectOpen(false)
      setCancelOpen(false)
      await refreshAll()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const pool = selected ? selected.entry_fee * selected.joined_count : 0
  const hasCustomSplit =
    selected?.split_winner_pct != null &&
    selected.split_organiser_pct != null &&
    selected.split_checker_pct != null &&
    selected.split_admin_pct != null
  const isUserTournament = Boolean(selected?.is_user_created)
  const defaultWinnerShare = isUserTournament
    ? Math.max(50, Math.min(100, settings?.user_tournament_winner_share ?? 50))
    : (settings?.winner_share ?? 40)
  const wShare = hasCustomSplit ? Number(selected?.split_winner_pct) : defaultWinnerShare
  const isOwn = selected?.organiser_id === profile?.id
  const adminOnlyVerify = Boolean(
    selected?.is_private ||
    (isUserTournament && settings?.user_tournaments_admin_verify_no_checker),
  )

  const timingsFor = (t: Tournament) => {
    const user = Boolean(t.is_user_created)
    const resultHours = user
      ? (settings?.user_result_deadline_hours ?? settings?.result_deadline_hours ?? 6)
      : (settings?.org_result_deadline_hours ?? settings?.result_deadline_hours ?? 6)
    const verifyExtraHours = user
      ? (settings?.user_verify_extra_hours ?? 1)
      : (settings?.org_verify_extra_hours ?? 1)
    const baseMs = new Date(t.started_at ?? t.start_time).getTime() + resultHours * 3600_000
    const submittedMs = t.result_submitted_at
      ? new Date(t.result_submitted_at).getTime() + verifyExtraHours * 3600_000
      : 0
    const deadlineMs = Math.max(baseMs, submittedMs)
    return { resultHours, verifyExtraHours, deadline: new Date(deadlineMs).toISOString(), overdue: deadlineMs < Date.now() }
  }

  return (
    <div className="stack">
      <PageHead
        title="Tournaments & disputes"
        sub="Audit every match, proof and payout. Settle or cancel disputed results."
        right={<Badge tone="info"><Trophy size={12} /> {counts.all} total</Badge>}
      />

      {error && <Alert tone="danger" title="Could not load tournaments">{error}</Alert>}

      <div className="filter-row">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { id: 'all', label: 'All', count: counts.all },
            { id: 'active', label: 'Active', count: counts.active },
            { id: 'verify', label: 'Verify', count: counts.verify },
            { id: 'disputed', label: 'Disputed', count: counts.disputed },
            { id: 'completed', label: 'Completed', count: counts.completed },
            { id: 'cancelled', label: 'Cancelled', count: counts.cancelled },
          ]}
        />
        <div className="search-wrap compact">
          <Search size={16} />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, organiser or game" />
        </div>
      </div>

      {loading ? (
        <Spinner label="Loading tournaments" />
      ) : filtered.length === 0 ? (
        <Empty icon={Trophy} title="Nothing in this tab" text="Change the filter or search for a different match." />
      ) : (
        <div className="admin-tournament-list">
          {filtered.map((t) => {
            const timing = timingsFor(t)
            const overdue = ['awaiting_verification', 'disputed'].includes(t.status) && timing.overdue
            const adminOnly = t.is_private || (t.is_user_created && Boolean(settings?.user_tournaments_admin_verify_no_checker))
            return (
              <button className="admin-tournament-row" key={t.id} onClick={() => setSelected(t)}>
                <span className={cn('admin-t-orb', `tone-${gameTone(t.game)}`)}>{t.game?.name?.slice(0, 2).toUpperCase() ?? 'AT'}</span>
                <div className="admin-t-main">
                  <div className="admin-t-title">
                    <b>{t.title}</b>
                    <StatusBadge status={t.status} />
                    {t.is_private && <Badge tone="info">Private</Badge>}
                    {t.is_user_created && <Badge tone="brand">User-created</Badge>}
                    {adminOnly && <Badge tone="warn">Admin verify</Badge>}
                    {overdue && <Badge tone="danger">auto-cancel due</Badge>}
                  </div>
                  <small>
                    {t.game?.name} · {t.mode} · {t.team_type} · @{t.organiser?.username ?? 'organiser'}
                  </small>
                  <div className="admin-t-meta">
                    <span><Clock size={12} /> {formatDateTime(t.start_time)}</span>
                    <span><Users size={12} /> {t.joined_count}/{t.total_slots}</span>
                    <span><Ticket size={12} /> {t.entry_fee === 0 ? 'FREE' : formatINR(t.entry_fee)}</span>
                  </div>
                </div>
                <div className="admin-t-right">
                  <b>{formatINR(t.entry_fee * t.joined_count)}</b>
                  <small>pool</small>
                  <ArrowRight size={15} />
                </div>
              </button>
            )
          })}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title ?? 'Tournament'}
        sub={selected ? `${selected.game?.name} · ${selected.mode} · ${selected.team_type} · ${formatDateTime(selected.start_time)}` : ''}
        size="lg"
        footer={
          selected ? (
            <>
              <Button variant="ghost" onClick={() => setSelected(null)}>Close</Button>
              {selected.status === 'awaiting_verification' && !isOwn && (
                <>
                  <Button variant="danger" icon={XCircle} onClick={() => setRejectOpen(true)}>Reject</Button>
                  <Button
                    icon={Check}
                    loading={busy === 'approve'}
                    onClick={() => run('approve', () => verifyTournament(selected.id, true, ''), 'Result approved and payouts settled.')}
                  >
                    Approve & settle
                  </Button>
                </>
              )}
              {selected.status === 'disputed' && (
                <>
                  <Button variant="danger" icon={XCircle} onClick={() => setCancelOpen(true)}>Cancel & refund</Button>
                  <Button
                    icon={Check}
                    loading={busy === 'settle'}
                    disabled={!selected.winner_id}
                    onClick={() => run('settle', () => adminResolveDispute(selected.id, 'settle'), 'Dispute settled and payouts credited.')}
                  >
                    Settle dispute
                  </Button>
                </>
              )}
              {['upcoming', 'full', 'live'].includes(selected.status) && (
                <Button variant="danger" icon={XCircle} onClick={() => setCancelOpen(true)}>Cancel & refund</Button>
              )}
              <Button variant="ghost" icon={XCircle} onClick={() => { setDeleteTxns(true); setDeleteOpen(true) }}>Delete</Button>
              <Link to={`/app/tournaments/${selected.id}`} className="btn btn-ghost btn-sm">Open page <ExternalLink size={14} /></Link>
            </>
          ) : null
        }
      >
        {!selected ? null : detail.loading ? (
          <Spinner label="Loading proof and participants" />
        ) : (
          <div className="admin-t-detail">
            <div className="admin-t-facts">
              <div><span>Status</span><StatusBadge status={selected.status} /></div>
              <div><span>Organiser</span><b>@{selected.organiser?.username ?? '—'}</b></div>
              <div><span>Entry</span><b>{selected.entry_fee === 0 ? 'FREE' : formatINR(selected.entry_fee)}</b></div>
              <div><span>Collected pool</span><b>{formatINR(pool)}</b></div>
              <div><span>Winner prize</span><b>{formatINR(Math.round((pool * wShare) / 100))}</b></div>
              <div><span>Winner</span><b>{selected.winner ? `@${selected.winner.username}` : 'Not declared'}</b></div>
              {detail.data?.joinPassword && <div><span>Join password</span><b>{detail.data.joinPassword}</b></div>}
              <div>
                <span>Verification</span>
                <b>{selected.is_private ? 'Private · admin only' : isUserTournament && settings?.user_tournaments_admin_verify_no_checker ? 'User-created · admin only (no checker)' : 'Checker/admin'}</b>
                {!['completed', 'cancelled'].includes(selected.status) && (
                  <button
                    className="inline-link"
                    onClick={() =>
                      run(
                        'privacy',
                        () => adminSetTournamentPrivate(selected.id, !selected.is_private),
                        selected.is_private ? 'Tournament is now public.' : 'Tournament is now private (admin verified).',
                      )
                    }
                  >
                    {selected.is_private ? 'Make public' : 'Make private'}
                  </button>
                )}
              </div>
            </div>

            {selected.status === 'disputed' && (
              <Alert tone="danger" title={adminOnlyVerify ? 'Admin rejected this result' : 'Checker rejected this result'}>
                {selected.rejection_reason || 'No reason recorded.'} Settle only if the proof is genuinely valid, otherwise
                cancel and refund every player.
                {!selected.is_user_created && ' A strike was added to the organiser.'}
              </Alert>
            )}
            {selected.cancelled_reason && (
              <Alert tone="warn" title="Cancellation reason">{selected.cancelled_reason}</Alert>
            )}
            {isOwn && (
              <Alert tone="warn" title="You are the organiser">You cannot approve your own match. Another admin or checker must verify it.</Alert>
            )}

            <div className="proof-box">
              {shotUrl ? (
                <a href={shotUrl} target="_blank" rel="noreferrer" className="proof-preview">
                  <img src={shotUrl} alt="Winner proof" />
                  <span><ImageIcon size={14} /> Open screenshot</span>
                </a>
              ) : (
                <div className="proof-preview placeholder"><ImageIcon size={24} /><span>No screenshot submitted</span></div>
              )}
              <div className="proof-info">
                <b>Result proof</b>
                {selected.proof_video_url ? (
                  videoUrl ? (
                    <a href={videoUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                      <PlayCircle size={15} /> Full match recording
                    </a>
                  ) : (
                    <span className="muted-note">Preparing recording…</span>
                  )
                ) : (
                  <span className="muted-note">No recording link submitted.</span>
                )}
                {selected.result_submitted_at && <span className="muted-note">Submitted {formatDateTime(selected.result_submitted_at)}</span>}
                {selected.verified_at && <span className="muted-note">Verified {formatDateTime(selected.verified_at)}</span>}
                {selected.result_note && <p>{selected.result_note}</p>}
                {['awaiting_verification', 'disputed'].includes(selected.status) && (
                  <div className="deadline-note">
                    <Clock size={13} /> Auto-refund deadline: {formatDateTime(timingsFor(selected).deadline)} ·
                    {' '}result due within {timingsFor(selected).resultHours}h of start + {timingsFor(selected).verifyExtraHours}h verification
                  </div>
                )}
                {selected.is_private && (
                  <span className="muted-note">Private tournament — verified by admin only.</span>
                )}
              </div>
            </div>

            <div className="detail-two">
              <div className="detail-section">
                <h4><Users size={15} /> Participants ({detail.data?.participants.length ?? 0})</h4>
                <div className="mini-player-list">
                  {detail.data?.participants.map((p) => (
                    <div key={p.id} className={p.user_id === selected.winner_id ? 'winner' : ''}>
                      <span>#{p.slot_no}</span>
                      <b>{p.ign}</b>
                      <small>UID {p.game_uid}</small>
                      {p.user_id === selected.winner_id && <Badge tone="success">Winner</Badge>}
                    </div>
                  ))}
                </div>
              </div>
              <div className="detail-section">
                <h4><ShieldCheck size={15} /> Payouts</h4>
                {detail.data?.payouts.length ? (
                  <div className="mini-payout-list">
                    {detail.data.payouts.map((p) => (
                      <div key={p.id}>
                        <span className={`payout-role role-${p.role}`}>{p.role}</span>
                        <b>@{p.username ?? '—'}</b>
                        <span>{formatINR(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="small-copy">No payouts yet. They are created when an approved result settles.</p>
                )}
              </div>
            </div>

            <div className="audit-mini">
              <span>Created {formatDateTime(selected.created_at)}</span>
              <span>Updated {formatDateTime(selected.updated_at)}</span>
              <span>{statusMeta[selected.status].label}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={rejectOpen && Boolean(selected)}
        onClose={() => setRejectOpen(false)}
        title="Reject result?"
        sub={selected?.is_user_created ? 'The match moves to disputed for admin review. No organiser strike is added.' : 'Organiser gets a strike. The match moves to disputed.'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              icon={XCircle}
              loading={busy === 'reject'}
              onClick={() => {
                if (!selected) return
                if (reason.trim().length < 3) return toast('Give a clear rejection reason (at least 3 characters).', 'error')
                void run('reject', () => verifyTournament(selected.id, false, reason.trim()), selected.is_user_created ? 'Result rejected and moved to disputed.' : 'Result rejected and organiser penalised.')
              }}
            >
              Reject result
            </Button>
          </>
        }
      >
        <div className="form">
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} placeholder="What is wrong with the proof?" maxLength={500} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={cancelOpen && Boolean(selected)}
        onClose={() => setCancelOpen(false)}
        title="Cancel and refund everyone?"
        sub="Every joined player is refunded automatically."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>Keep match</Button>
            <Button
              variant="danger"
              icon={XCircle}
              loading={busy === 'cancel'}
              onClick={() => {
                if (!selected) return
                if (reason.trim().length < 3) return toast('Give a cancellation reason (at least 3 characters).', 'error')
                void run('cancel', () => cancelTournament(selected.id, reason.trim()), 'Tournament cancelled and entries refunded.')
              }}
            >
              Cancel & refund
            </Button>
          </>
        }
      >
        <div className="form">
          <Alert tone="warn" title="Refund is automatic">
            Entry fees return to each player&apos;s wallet instantly. Organisers do not receive a strike when admin cancels.
          </Alert>
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Reason shown to players" maxLength={500} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={deleteOpen && Boolean(selected)}
        onClose={() => setDeleteOpen(false)}
        title="Permanently delete tournament?"
        sub="This removes the tournament and cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              icon={XCircle}
              loading={busy === 'delete'}
              onClick={() => selected && run('delete', async () => {
                await adminDeleteTournament(selected.id, deleteTxns)
                setSelected(null)
              }, 'Tournament permanently deleted.')}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        <div className="form">
          <Alert tone="danger" title="Use for old or fake data">
            Deletes “{selected?.title}”, its participants, payouts, room credentials, join password and promotions.
            {selected && !['completed', 'cancelled'].includes(selected.status) && ' Active/pending matches are cancelled and all players refunded first.'}
            {' '}If linked transactions are deleted, any locked prize amounts are released to available balance first.
          </Alert>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
            <input type="checkbox" checked={deleteTxns} onChange={(e) => setDeleteTxns(e.target.checked)} />
            Also delete wallet transactions linked to this tournament
          </label>
        </div>
      </Modal>
    </div>
  )
}
