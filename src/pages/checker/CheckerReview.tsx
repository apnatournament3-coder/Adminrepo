import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileWarning,
  ImageIcon,
  MessageSquare,
  PlayCircle,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { getParticipants, getPayouts, getTournament, mediaUrl, verifyTournament } from '../../lib/api'
import { useAsync, useCountdown } from '../../hooks/useAsync'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Countdown,
  Empty,
  Field,
  Modal,
  PageHead,
  Spinner,
  StatusBadge,
  Textarea,
} from '../../components/ui'
import { cn, errorMessage, formatDateTime, formatINR, gameTone } from '../../lib/utils'

export function CheckerReview() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { profile, settings } = useAuth()
  const { toast, success } = useToast()

  const [shotUrl, setShotUrl] = useState<string | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [approving, setApproving] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)

  const { data, loading, error, reload } = useAsync(async () => {
    if (!id || !profile) return null
    const t = await getTournament(id, profile.id)
    if (!t) throw new Error('Tournament not found.')
    if (t.is_private && !profile.is_admin) throw new Error('Private tournaments are reviewed by admin only.')
    if (t.is_user_created && settings?.user_tournaments_admin_verify_no_checker && !profile.is_admin) {
      throw new Error('This user-created tournament is verified by an admin only (no checker assigned).')
    }
    const [participants, payouts] = await Promise.all([
      getParticipants(id).catch(() => []),
      getPayouts(id).catch(() => []),
    ])
    return { t, participants, payouts }
  }, [id, profile?.id, settings?.user_tournaments_admin_verify_no_checker])

  const t = data?.t
  const resultHours = t?.is_user_created
    ? (settings?.user_result_deadline_hours ?? settings?.result_deadline_hours ?? 6)
    : (settings?.org_result_deadline_hours ?? settings?.result_deadline_hours ?? 6)
  const verifyExtraHours = t?.is_user_created
    ? (settings?.user_verify_extra_hours ?? 1)
    : (settings?.org_verify_extra_hours ?? 1)
  const prizeHoldHours = settings?.prize_hold_hours ?? 24
  const deadline = useMemo(() => {
    if (!t) return null
    const base = new Date(t.started_at ?? t.start_time).getTime() + resultHours * 3600_000
    const submittedGrace = t.result_submitted_at
      ? new Date(t.result_submitted_at).getTime() + verifyExtraHours * 3600_000
      : 0
    return new Date(Math.max(base, submittedGrace)).toISOString()
  }, [t?.started_at, t?.start_time, t?.result_submitted_at, resultHours, verifyExtraHours])
  const secondsLeft = useCountdown(deadline)
  const isOwn = t?.organiser_id === profile?.id
  const winner = data?.participants.find((p) => p.user_id === t?.winner_id)

  const checkItems = [
    { key: 'uid', label: 'Winner screenshot shows the selected winner’s game UID' },
    { key: 'score', label: 'Scoreboard / result matches the submitted winner' },
    { key: 'recording', label: 'Full-match recording is accessible and covers the whole match' },
    { key: 'match', label: 'Proof is from this tournament, mode and slot count' },
    { key: 'collusion', label: 'No sign of organiser–winner collusion or fake proof' },
  ]
  const allChecked = checkItems.every((c) => checks[c.key])

  useEffect(() => {
    if (!t?.proof_screenshot_url) return
    mediaUrl(t.proof_screenshot_url, 'proofs').then(setShotUrl).catch(() => setShotUrl(null))
  }, [t?.proof_screenshot_url])

  useEffect(() => {
    if (!t?.proof_video_url) return
    mediaUrl(t.proof_video_url, 'videos').then(setVideoUrl).catch(() => setVideoUrl(null))
  }, [t?.proof_video_url])

  const approve = async () => {
    if (!t) return
    if (!allChecked) return toast('Confirm every checklist item before approving.', 'error')
    setApproving(true)
    try {
      await verifyTournament(t.id, true, '')
      success(t.is_user_created ? 'Result approved. Payouts settled.' : 'Result approved. Payouts settled. Your checker share credited to wallet.')
      navigate('/checker')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setApproving(false)
    }
  }

  const reject = async () => {
    if (!t) return
    if (reason.trim().length < 4) return toast('Give a clear rejection reason.', 'error')
    setRejecting(true)
    try {
      await verifyTournament(t.id, false, reason.trim())
      success(t.is_user_created ? 'Result rejected. Admin was notified for dispute review.' : 'Result rejected. Organiser received a strike and admin was notified.')
      navigate('/checker')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setRejecting(false)
    }
  }

  if (loading) {
    return (
      <div className="stack">
        <PageHead title="Review proof" back="/checker" />
        <Spinner label="Loading proof and participants" />
      </div>
    )
  }

  if (error || !t) {
    return (
      <div className="stack">
        <PageHead title="Review proof" back="/checker" />
        <Empty icon={FileWarning} title="Could not open this match" text={error || 'Tournament not found.'} />
      </div>
    )
  }

  const pool = t.entry_fee * t.joined_count
  const hasCustomSplit =
    t.split_winner_pct != null &&
    t.split_organiser_pct != null &&
    t.split_checker_pct != null &&
    t.split_admin_pct != null
  const userDefaultWinner = Math.max(50, Math.min(100, settings?.user_tournament_winner_share ?? 50))
  const wShare = hasCustomSplit
    ? Number(t.split_winner_pct)
    : (t.is_user_created ? userDefaultWinner : (settings?.winner_share ?? 40))
  const oShare = hasCustomSplit
    ? Number(t.split_organiser_pct)
    : (t.is_user_created ? 100 - userDefaultWinner : (settings?.organiser_share ?? 20))
  const cShare = hasCustomSplit
    ? Number(t.split_checker_pct)
    : (t.is_user_created ? 0 : (settings?.checker_share ?? 20))
  const aShare = hasCustomSplit
    ? Number(t.split_admin_pct)
    : (t.is_user_created ? 0 : (settings?.admin_share ?? 20))
  const creatorShare = t.is_user_created ? Number(t.split_organiser_pct ?? 100 - wShare) : oShare
  const proofMissing = !t.proof_screenshot_url || !t.proof_video_url
  const locked = t.status !== 'awaiting_verification'

  return (
    <div className="stack">
      <PageHead
        title="Verify winner proof"
        sub="Approve only when every checklist item is confirmed."
        back="/checker"
        right={<StatusBadge status={t.status} />}
      />

      {isOwn && (
        <Alert tone="danger" title="You are the organiser">
          You cannot verify your own tournament. Admin must review this result.
        </Alert>
      )}
      {t.status === 'awaiting_verification' && proofMissing && (
        <Alert tone="warn" title="Proof is incomplete">
          Both the winner screenshot and the full match recording are required before a result can be approved.
        </Alert>
      )}
      {locked && (
        <Alert tone="warn" title="This result is not awaiting approval">
          {t.status === 'disputed'
            ? `It was rejected: ${t.rejection_reason ?? 'see reason'}. Admin will resolve it.`
            : `Current status: ${t.status}. Only matches awaiting verification can be approved.`}
        </Alert>
      )}
      {t.status === 'awaiting_verification' && secondsLeft < 900 && (
        <Alert tone="danger" title="Auto-refund is close">
          Only {Math.max(0, Math.floor(secondsLeft / 60))} minute{Math.floor(secondsLeft / 60) === 1 ? '' : 's'} remain before the automatic result deadline cancels and refunds
          this match. Review now.
        </Alert>
      )}

      <div className="review-layout">
        <div className="review-main">
          <section className="card">
            <div className="review-head">
              <div>
                <span className="eyebrow">{t.game?.name} · {t.mode} · {t.team_type}</span>
                <h2>{t.title}</h2>
                <p>
                  Hosted by <b>@{t.organiser?.username ?? 'organiser'}</b> · {t.joined_count}/{t.total_slots} slots ·{' '}
                  {t.entry_fee === 0 ? 'FREE entry' : `${formatINR(t.entry_fee)} entry`}
                </p>
              </div>
              <Badge tone="warn"><Clock size={12} /> <Countdown target={deadline} /></Badge>
            </div>
            <div className="review-stats">
              <div><small>Collected pool</small><b>{formatINR(pool)}</b></div>
              <div><small>Winner prize</small><b className="green">{formatINR(Math.round((pool * wShare) / 100))}</b></div>
              <div><small>You receive</small><b>{formatINR(Math.round((pool * cShare) / 100))}</b></div>
              <div><small>Start time</small><b className="smaller">{formatDateTime(t.start_time)}</b></div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2><Trophy size={17} /> Declared winner</h2>
              <Badge tone="success">Organiser submission</Badge>
            </div>
            {winner ? (
              <div className="winner-proof">
                <Avatar name={winner.username ?? winner.ign} url={winner.avatar_url} size={48} />
                <div>
                  <b>{winner.ign}</b>
                  <small>@{winner.username ?? winner.user_id.slice(0, 8)} · UID {winner.game_uid} · slot #{winner.slot_no}</small>
                </div>
                <span className="winner-prize">{formatINR(Math.round((pool * wShare) / 100))}</span>
              </div>
            ) : (
              <Alert tone="danger">No winner participant found. Reject and ask the organiser to resubmit.</Alert>
            )}
            {t.result_note && <div className="proof-note"><MessageSquare size={14} /> {t.result_note}</div>}
          </section>

          <section className="card">
            <div className="card-head">
              <h2><ImageIcon size={17} /> Winner screenshot</h2>
              {shotUrl && <a href={shotUrl} target="_blank" rel="noreferrer" className="text-link">Open full size <ExternalLink size={13} /></a>}
            </div>
            {shotUrl ? (
              <a href={shotUrl} target="_blank" rel="noreferrer" className="proof-full">
                <img src={shotUrl} alt="Winner screenshot proof" />
                <span><ImageIcon size={15} /> Tap to inspect the raw screenshot</span>
              </a>
            ) : (
              <Empty icon={ImageIcon} title="Screenshot unavailable" text="Could not create a signed link. Check storage access and try reloading." />
            )}
          </section>

          <section className="card">
            <div className="card-head"><h2><PlayCircle size={17} /> Full match recording</h2></div>
            {t.proof_video_url ? (
              <div className="video-box">
                <span><PlayCircle size={26} /></span>
                <div>
                  <b>Organiser submitted a recording link</b>
                  <small>{t.proof_video_url}</small>
                </div>
                {videoUrl ? (
                  <a href={videoUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                    Watch <ExternalLink size={14} />
                  </a>
                ) : (
                  <small className="muted-note">Preparing video…</small>
                )}
              </div>
            ) : (
              <Alert tone="danger">No recording was submitted. Approving without a full recording is not allowed by policy.</Alert>
            )}
          </section>

          <section className="card">
            <div className="card-head"><h2><Users size={17} /> Participants</h2><Badge tone="muted">{data?.participants.length ?? 0}</Badge></div>
            <div className="review-player-list">
              {data?.participants.map((p) => (
                <div className={cn('review-player', p.user_id === t.winner_id && 'winner')} key={p.id}>
                  <span className="slot-no">#{p.slot_no}</span>
                  <Avatar name={p.username ?? p.ign} size={30} />
                  <div><b>{p.ign}</b><small>@{p.username ?? p.user_id.slice(0, 6)} · UID {p.game_uid}</small></div>
                  {p.user_id === t.winner_id && <Badge tone="success">Winner</Badge>}
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="review-side">
          <section className="card sticky-card">
            <div className="card-head"><h2><ShieldCheck size={17} /> Verification checklist</h2></div>
            <div className="check-list">
              {checkItems.map((c) => (
                <label className="check-item" key={c.key}>
                  <input
                    type="checkbox"
                    checked={Boolean(checks[c.key])}
                    onChange={(e) => setChecks((prev) => ({ ...prev, [c.key]: e.target.checked }))}
                  />
                  <span>{c.label}</span>
                </label>
              ))}
            </div>

            <Button block size="lg" icon={CheckCircle2} loading={approving} onClick={approve} disabled={!allChecked || locked || isOwn || proofMissing}>
              Approve & settle payouts
            </Button>
            <Button block variant="danger" icon={XCircle} onClick={() => setRejectOpen(true)} disabled={locked || isOwn}>
              Reject proof
            </Button>
            <div className="publish-note">
              <AlertTriangle size={13} /> {t.is_user_created
                ? 'Approving credits the winner and creator shares. No checker or platform share is deducted.'
                : 'Approving credits the organiser, checker and platform shares instantly.'}
              {prizeHoldHours > 0 ? ` The winner prize is held for ${prizeHoldHours} hour${prizeHoldHours === 1 ? '' : 's'} before withdrawal.` : ' The winner prize is credited instantly.'}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2><Wallet size={17} /> Payout preview</h2></div>
            <div className="preview-payouts">
              <div><span>Winner</span><b>{formatINR(Math.round((pool * wShare) / 100))}</b><small>{prizeHoldHours > 0 ? `locked ${prizeHoldHours}h` : 'credited now'}</small></div>
              <div><span>{t.is_user_created ? 'Creator' : 'Organiser'}</span><b>{formatINR(Math.round((pool * creatorShare) / 100))}</b></div>
              <div><span>You (checker)</span><b>{formatINR(Math.round((pool * cShare) / 100))}</b><small>credited now</small></div>
              <div><span>Platform</span><b>{formatINR(Math.round((pool * aShare) / 100))}</b></div>
            </div>
            <div className="breakdown-note">Calculated from the actual {t.joined_count} joined slots, not the maximum.</div>
          </section>

          <section className="card caution-card">
            <span className={cn('game-glyph', `tone-${gameTone(t.game)}`)}>!</span>
            <div>
              <b>When in doubt, reject</b>
              <small>Admin can still settle a disputed match after a deeper audit. A wrong approval is much harder to reverse.</small>
            </div>
          </section>

          <Link to="/checker" className="btn btn-ghost btn-sm btn-block"><ArrowLeft size={15} /> Back to queue</Link>
        </aside>
      </div>

      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Reject this proof?"
        sub={t.is_user_created ? 'The match moves to disputed and admin is notified.' : 'The organiser gets a strike and admin is notified.'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={reject} loading={rejecting} icon={XCircle}>Reject result</Button>
          </>
        }
      >
        <div className="form">
          <Alert tone="danger" title="Be specific">
            Say exactly what is wrong: UID mismatch, wrong match, partial recording, edited screenshot or suspected collusion.
          </Alert>
          <Field label="Rejection reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} placeholder="e.g. Screenshot UID does not match the winner's registered UID." maxLength={500} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
