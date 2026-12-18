import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clipboard,
  Clock,
  Copy,
  ExternalLink,
  Flag,
  Gamepad2,
  ImageIcon,
  Info,
  Lock,
  LockOpen,
  Medal,
  Percent,
  PlayCircle,
  Plus,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  cancelTournament,
  organiserEndMatch,
  reportAndBanCheater,
  organiserSetCheckin,
  organiserStartMatch,
  promoteTournament,
  getParticipants,
  getPayouts,
  getRoomCredentials,
  getTournament,
  getTournamentJoinPassword,
  joinTournament,
  mediaUrl,
  submitCredentials,
  submitTournamentResult,
  uploadPrivate,
  type RoomCredentials,
} from '../lib/api'
import { useAsync, useCountdown } from '../hooks/useAsync'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Countdown,
  CopyButton,
  Empty,
  Field,
  Input,
  Modal,
  PageHead,
  Progress,
  Select,
  Spinner,
  StatusBadge,
  Textarea,
} from '../components/ui'
import { cn, errorMessage, formatDateTime, formatINR, gameTone, isBanned, isHttpUrl, statusMeta } from '../lib/utils'
import type { Participant, Payout, Tournament } from '../lib/types'
import { compressImage } from '../lib/auth'

export function TournamentDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { profile, wallet, settings, refreshWallet, setUnread } = useAuth()
  const { toast, success } = useToast()

  const [joinOpen, setJoinOpen] = useState(false)
  const [ign, setIgn] = useState('')
  const [uid, setUid] = useState('')
  const [joinBusy, setJoinBusy] = useState(false)
  const [matchBusy, setMatchBusy] = useState<'start' | 'end' | string | null>(null)
  const [joinError, setJoinError] = useState('')
  const [joinPass, setJoinPass] = useState('')

  const [credsOpen, setCredsOpen] = useState(false)
  const [credForm, setCredForm] = useState(false)
  const [roomId, setRoomId] = useState('')
  const [roomPass, setRoomPass] = useState('')
  const [credBusy, setCredBusy] = useState(false)

  const [resultOpen, setResultOpen] = useState(false)
  const [winnerId, setWinnerId] = useState('')
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [resultNote, setResultNote] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [resultBusy, setResultBusy] = useState(false)

  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelBusy, setCancelBusy] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportPlayer, setReportPlayer] = useState('')
  const [reportReason, setReportReason] = useState('')
  const [reportPenalise, setReportPenalise] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)

  const [revealTick, setRevealTick] = useState(0)
  const [revealFetched, setRevealFetched] = useState(false)
  const [proofUrl, setProofUrl] = useState<string | null>(null)
  const [proofVideoUrl, setProofVideoUrl] = useState<string | null>(null)
  const popupShown = useRef(false)

  const { data, loading, error, reload, setData } = useAsync(async () => {
    if (!id || !profile) return null
    const t = await getTournament(id, profile.id)
    if (!t) throw new Error('Tournament not found.')
    let participants: Participant[] = []
    let payouts: Payout[] = []
    try {
      participants = await getParticipants(id)
    } catch {
      /* not privileged */
    }
    try {
      payouts = await getPayouts(id)
    } catch {
      /* not privileged */
    }
    return { t, participants, payouts }
  }, [id, profile?.id])

  const tournament = data?.t
  const isOwner = tournament?.organiser_id === profile?.id
  const checkerOn = Boolean(profile?.can_check && profile.check_on)
  const adminOn = Boolean(profile?.is_admin && profile.admin_access)
  const privileged = isOwner || checkerOn || adminOn
  const joined = Boolean(tournament?.my_entry)
  const banned = profile ? isBanned(profile.banned_until, profile.is_banned) : false

  const isUserTournament = Boolean(tournament?.is_user_created)
  const leadMin = isUserTournament
    ? (settings?.user_min_start_lead_minutes ?? 10)
    : (settings?.org_min_start_lead_minutes ?? 10)
  // Fixed timing rules
  const joinCloseMin: number = 0
  const revealMin: number = 10
  const roomGraceMin: number = 0
  const startOpenMin: number = 0
  const startGraceMin: number = 5
  const checkInOpenMin: number = 10
  const resultDeadlineHours: number = 6
  const verifyExtraHours: number = 1
  const prizeHoldHours = 0
  const reportWindowHours = 10
  const adminOnlyVerify = Boolean(
    tournament?.is_private ||
    (isUserTournament && settings?.user_tournaments_admin_verify_no_checker),
  )

  const secondsToStart = useCountdown(tournament?.start_time)
  const started = secondsToStart <= 0
  const revealAt = useMemo(
    () => (tournament ? new Date(new Date(tournament.start_time).getTime() - revealMin * 60_000).toISOString() : null),
    [tournament?.start_time, revealMin],
  )

  const creds = useAsync<RoomCredentials | null>(async () => {
    if (!id || (!joined && !isOwner && !adminOn)) return null
    try {
      return await getRoomCredentials(id)
    } catch {
      return null
    }
  }, [id, joined, isOwner, adminOn, revealTick])

  const joinPassword = useAsync<string | null>(async () => {
    if (!id || !tournament || (!isOwner && !adminOn)) return null
    try {
      return await getTournamentJoinPassword(id)
    } catch {
      return null
    }
  }, [id, tournament?.organiser_id, isOwner, adminOn])

  useEffect(() => {
    if (!joined) return
    if (secondsToStart <= revealMin * 60 && !revealFetched) {
      setRevealFetched(true)
      setRevealTick((v) => v + 1)
    }
  }, [joined, secondsToStart, revealFetched, revealMin])

  // Exact reveal trigger (small buffer for server/client clock skew).
  useEffect(() => {
    if (!joined || !revealAt || creds.data?.revealed) return
    const ms = new Date(revealAt).getTime() - Date.now()
    const fire = () => setRevealTick((v) => v + 1)
    if (ms <= 0) { fire(); return }
    const t = window.setTimeout(fire, ms + 1500)
    return () => window.clearTimeout(t)
  }, [joined, revealAt, creds.data?.revealed])

  // If we checked too early (server clock edge) or details were added late, retry until revealed.
  useEffect(() => {
    if (!joined || creds.data?.revealed) return
    if (secondsToStart > revealMin * 60) return
    const t = window.setInterval(() => setRevealTick((v) => v + 1), 10000)
    return () => window.clearInterval(t)
  }, [joined, creds.data?.revealed, secondsToStart, revealMin])

  useEffect(() => {
    if (!tournament?.proof_screenshot_url || !privileged) return
    mediaUrl(tournament.proof_screenshot_url, 'proofs').then(setProofUrl).catch(() => setProofUrl(null))
  }, [tournament?.proof_screenshot_url, privileged])

  useEffect(() => {
    if (!tournament?.proof_video_url || !privileged) return
    mediaUrl(tournament.proof_video_url, 'videos').then(setProofVideoUrl).catch(() => setProofVideoUrl(null))
  }, [tournament?.proof_video_url, privileged])

  useEffect(() => {
    if (creds.data?.revealed && joined && !popupShown.current) {
      const key = `room-seen-${id}`
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1')
        setCredsOpen(true)
      }
      popupShown.current = true
    }
  }, [creds.data?.revealed, joined, id])

  if (loading) {
    return (
      <div className="stack">
        <PageHead title="Tournament" sub="Loading match…" back="/app/tournaments" />
        <Spinner label="Opening tournament" />
      </div>
    )
  }

  if (error || !tournament) {
    return (
      <div className="stack">
        <PageHead title="Tournament" back="/app/tournaments" />
        <Empty
          icon={Trophy}
          title="Tournament not available"
          text={error || 'It may have been removed.'}
          action={<Link to="/app/tournaments" className="btn btn-primary">Browse tournaments</Link>}
        />
      </div>
    )
  }

  const tone = gameTone(tournament.game)
  const pool = tournament.entry_fee * tournament.joined_count
  const hasCustomSplit =
    tournament.split_winner_pct != null &&
    tournament.split_organiser_pct != null &&
    tournament.split_checker_pct != null &&
    tournament.split_admin_pct != null
  const defaultWinnerShare = isUserTournament
    ? Math.max(50, Math.min(100, settings?.user_tournament_winner_share ?? 50))
    : (settings?.winner_share ?? 40)
  const defaultOrgShare = isUserTournament ? 100 - defaultWinnerShare : (settings?.organiser_share ?? 20)
  const defaultChkShare = isUserTournament ? 0 : (settings?.checker_share ?? 20)
  const defaultAdmShare = isUserTournament ? 0 : (settings?.admin_share ?? 20)
  const winnerShare = hasCustomSplit ? Number(tournament.split_winner_pct) : defaultWinnerShare
  const orgShare = hasCustomSplit ? Number(tournament.split_organiser_pct) : defaultOrgShare
  const chkShare = hasCustomSplit ? Number(tournament.split_checker_pct) : defaultChkShare
  const admShare = hasCustomSplit ? Number(tournament.split_admin_pct) : defaultAdmShare
  const winnerAmount = isUserTournament
    ? Math.round((pool * winnerShare) / 100)
    : Math.round((pool * winnerShare) / 100)
  const orgAmount = isUserTournament ? pool - winnerAmount : Math.round((pool * orgShare) / 100)
  const chkAmount = isUserTournament ? 0 : Math.round((pool * chkShare) / 100)
  const admAmount = isUserTournament ? 0 : Math.round((pool * admShare) / 100)
  const canAfford = wallet.balance >= tournament.entry_fee
  const canJoinNow = tournament.status === 'upcoming' && secondsToStart > 0 && !joined && !banned && !settings?.maintenance_mode && tournament.joined_count < tournament.total_slots
  const resultBaseMs = new Date(tournament.started_at ?? tournament.start_time).getTime()
  const resultDeadlineAt = new Date(resultBaseMs + resultDeadlineHours * 3600_000).toISOString()
  const resultSubmitOpen = Boolean(tournament.started_at && tournament.ended_at) &&
    Date.now() <= resultBaseMs + resultDeadlineHours * 3600_000 &&
    ['live', 'awaiting_verification', 'disputed'].includes(tournament.status)
  const verifyDeadlineAt = (() => {
    if (!tournament.result_submitted_at) return resultDeadlineAt
    const base = resultBaseMs + resultDeadlineHours * 3600_000
    const extra = new Date(tournament.result_submitted_at).getTime() + verifyExtraHours * 3600_000
    return new Date(Math.max(base, extra)).toISOString()
  })()
  // Fixed rule: room details must be added at least 10 minutes before start.
  const canEditCreds = ['upcoming', 'full', 'live'].includes(tournament.status) && secondsToStart >= 10 * 60
  const detailsDeadlineSeconds = secondsToStart - 10 * 60
  const checkInOpen = !tournament.started_at && secondsToStart <= checkInOpenMin * 60 && secondsToStart > -(startGraceMin * 60) && ['upcoming', 'full'].includes(tournament.status)
  const hasRoomDetails = Boolean(creds.data?.room_id && creds.data?.room_pass)
  const showDetailsCountdown = isOwner && !hasRoomDetails && ['upcoming', 'full'].includes(tournament.status) && secondsToStart <= 15 * 60 && secondsToStart > 10 * 60
  const startWindowOpen = secondsToStart <= startOpenMin * 60 && secondsToStart > -(startGraceMin * 60)
  const canStartNow = startWindowOpen && hasRoomDetails
  // Private tournaments and admin-only user-created tournaments are verified by admin.
  // Checkers must not see or use reporting controls for those tournaments.
  const checkerCanReport = checkerOn && (adminOn || (!adminOnlyVerify && (['awaiting_verification', 'disputed'].includes(tournament.status) || tournament.checker_id === profile?.id)))
  const canReportUnfair = Boolean(tournament.ended_at) && (Date.now() - new Date(tournament.ended_at as string).getTime()) < reportWindowHours * 3600_000 && (isOwner || adminOn || checkerCanReport)

  const openJoin = () => {
    setJoinError('')
    setIgn('')
    setUid('')
    setJoinPass('')
    setJoinOpen(true)
  }

  const doJoin = async (e: React.FormEvent) => {
    e.preventDefault()
    setJoinError('')
    if (ign.trim().length < 2) return setJoinError('Enter your in-game name.')
    if (uid.trim().length < 4) return setJoinError('Enter your game UID.')
    setJoinBusy(true)
    try {
      const res = await joinTournament(tournament.id, ign.trim(), uid.trim(), joinPass.trim() || undefined)
      success(`Slot #${res.slot_no} is yours. Entry fee deducted.`)
      await refreshWallet()
      setJoinOpen(false)
      await reload()
    } catch (err) {
      setJoinError(errorMessage(err))
    } finally {
      setJoinBusy(false)
    }
  }

  const saveCredentials = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canEditCreds) return toast('Room details can be edited only until 10 minutes before start.', 'error')
    if (!roomId.trim() || !roomPass.trim()) return toast('Enter room ID and password.', 'error')
    setCredBusy(true)
    try {
      await submitCredentials(tournament.id, roomId.trim(), roomPass.trim())
      success(`Room details saved. Joined players will see them ${revealMin} minute${revealMin === 1 ? '' : 's'} before start.`)
      setCredForm(false)
      await reload()
      setRevealTick((v) => v + 1)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setCredBusy(false)
    }
  }

  const doSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!winnerId) return toast('Choose the winner.', 'error')
    if (!videoFile) return toast('Upload the full match screen recording video.', 'error')
    if (!proofFile) return toast('Upload the winner screenshot.', 'error')
    if (!profile) return
    setResultBusy(true)
    try {
      const compressed = await compressImage(proofFile)
      const proofPath = await uploadPrivate('proofs', compressed, profile.id, 'result-')
      const videoPath = await uploadPrivate('videos', videoFile, profile.id, 'video-')
      await submitTournamentResult({
        tournamentId: tournament.id,
        winnerUserId: winnerId,
        videoUrl: videoPath,
        screenshotPath: proofPath,
        note: resultNote.trim(),
      })
      success(adminOnlyVerify ? 'Result submitted. An admin will verify the proof.' : 'Result submitted. A scam checker will verify the proof.')
      setResultOpen(false)
      setVideoFile(null)
      await reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setResultBusy(false)
    }
  }

  const doCancel = async () => {
    if (cancelReason.trim().length < 3) return toast('Give a cancellation reason.', 'error')
    setCancelBusy(true)
    try {
      await cancelTournament(tournament.id, cancelReason.trim())
      success('Tournament cancelled and all entry fees refunded.')
      await refreshWallet()
      setCancelOpen(false)
      await reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setCancelBusy(false)
    }
  }

  const doReport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reportPlayer) return toast('Select a player to report.', 'error')
    if (reportReason.trim().length < 3) return toast('Give a reason (at least 3 characters).', 'error')
    setReportBusy(true)
    try {
      await reportAndBanCheater(tournament.id, reportPlayer, reportReason.trim(), reportPenalise)
      success('Report submitted.')
      setReportOpen(false)
      await reload()
      await refreshWallet()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setReportBusy(false)
    }
  }

  const share = async () => {
    const url = window.location.href
    const downloadUrl = 'https://github.com/apnatournament3-coder/Adminrepo/releases/latest/download/apka-tournament.apk'
    const sharePool = (tournament?.entry_fee ?? 0) * (tournament?.joined_count ?? 0)
    const winnerPrize = Math.floor((sharePool * winnerShare) / 100)
    const codeLine = tournament?.join_code ? `\n🔑 Join code: ${tournament.join_code}` : ''
    const text = `🏆 ${tournament?.title ?? 'Tournament'}\n🎮 ${tournament?.game?.name ?? 'Game'} • ${tournament?.mode ?? ''}\n💰 Entry ₹${tournament?.entry_fee ?? 0} • Winner prize ~₹${winnerPrize}${codeLine}\n🔗 Join: ${url}\n📲 Download app: ${downloadUrl}`
    try {
      if (navigator.share) {
        await navigator.share({ title: tournament?.title || 'Apka Tournament', text, url })
      } else {
        await navigator.clipboard.writeText(text)
        success('Share message copied.')
      }
    } catch {
      /* cancelled */
    }
  }

  const waLink = `https://wa.me/?text=${encodeURIComponent(`Join "${tournament.title}" on Apka Tournament — ${window.location.href}`)}`

  return (
    <div className="stack detail-page">
      <div className="detail-topline">
        <Link to="/app/tournaments" className="back-link"><ArrowLeft size={16} /> All tournaments</Link>
        <div className="detail-actions">
          <button className="icon-btn" onClick={share} aria-label="Share"><Share2 size={17} /></button>
          {tournament.status === 'upcoming' && <a className="icon-btn" href={waLink} target="_blank" rel="noreferrer" aria-label="Share on WhatsApp"><ExternalLink size={17} /></a>}
        </div>
      </div>

      <div className={cn('detail-hero', `tone-${tone}`)}>
        {tournament.banner_url ? (
          <img src={tournament.banner_url} alt="" className="detail-hero-img" />
        ) : (
          <>
            <span className="detail-orb o1" />
            <span className="detail-orb o2" />
            <span className="detail-mark">{tournament.game?.name?.slice(0, 2).toUpperCase() ?? 'AT'}</span>
          </>
        )}
        <div className="detail-hero-overlay">
          <div className="detail-badges">
            <Badge tone="dark">{tournament.game?.name}</Badge>
            <StatusBadge status={tournament.status} />
            {tournament.entry_fee === 0 && <Badge tone="success">FREE ENTRY</Badge>}
          </div>
          <h1>{tournament.title}</h1>
          <div className="detail-sub">
            <span><Gamepad2 size={15} /> {tournament.mode} · {tournament.team_type}</span>
            <span><CalendarClock size={15} /> {formatDateTime(tournament.start_time)}</span>
            <span><Users size={15} /> {tournament.joined_count}/{tournament.total_slots} slots</span>
          </div>
          <div className="detail-org">
            <Avatar name={tournament.organiser?.username} size={26} />
            <span>Hosted by <b>@{tournament.organiser?.username ?? 'organiser'}</b></span>
          </div>
          {tournament.join_code && (
            <div style={{ marginTop: 8, fontSize: 13, opacity: 0.95 }}>
              Join code: <b style={{ letterSpacing: 1 }}>{tournament.join_code}</b>
            </div>
          )}
        </div>
      </div>

      <div className="match-timer-strip">
        <div className="match-timer-left">
          <span className="match-timer-label">
            {tournament.status === 'completed' ? 'Match completed successfully'
              : tournament.status === 'cancelled' ? 'Match cancelled'
              : tournament.ended_at ? 'Match ended'
              : tournament.started_at ? 'Match started'
              : secondsToStart > 0 ? 'Starts in'
              : 'Start time reached'}
          </span>
          <small>
            {tournament.ended_at
              ? `Ended at ${formatDateTime(tournament.ended_at)}`
              : tournament.started_at
                ? `Started at ${formatDateTime(tournament.started_at)}`
                : `Start time: ${formatDateTime(tournament.start_time)}`}
          </small>
        </div>
        <div className="match-timer-right">
          {!tournament.started_at && !['completed','cancelled'].includes(tournament.status) ? (
            <Countdown target={tournament.start_time} className="big-countdown" />
          ) : tournament.started_at && !tournament.ended_at ? (
            <span className="live-pill"><span className="live-dot" /> LIVE</span>
          ) : tournament.ended_at ? (
            <span className="live-pill ended">Match ended</span>
          ) : null}
        </div>
      </div>

      {tournament.status === 'cancelled' && (
        <Alert tone="danger" title="Tournament cancelled">
          {tournament.cancelled_reason ?? 'This match was cancelled.'} Entry fees are refunded automatically to participants.
        </Alert>
      )}
      {tournament.status === 'disputed' && (
        <Alert tone="danger" title="Result rejected — admin review">
          {tournament.rejection_reason || 'The checker rejected the submitted proof.'} Admin will settle or refund this match.
        </Alert>
      )}
      {tournament.status === 'awaiting_verification' && (
        <Alert tone="warn" title="Result under review">
          {adminOnlyVerify
            ? 'Winner and proof were submitted. An admin must approve this result before payouts (no scam checker is assigned).'
            : 'Winner and proof were submitted. A scam checker (who is not the organiser) must approve it before payouts.'}
        </Alert>
      )}
      {banned && (
        <Alert tone="danger" title="Account restricted">You cannot join tournaments while restricted. Appeal from Support.</Alert>
      )}

      <div className="detail-layout">
        <div className="detail-main">
          <section className="card">
            <div className="card-head">
              <h2>Match details</h2>
              <StatusBadge status={tournament.status} />
            </div>
            <div className="info-grid">
              <div className="info-tile"><small>Entry fee</small><b className={tournament.entry_fee === 0 ? 'green' : ''}>{tournament.entry_fee === 0 ? 'FREE' : formatINR(tournament.entry_fee)}</b></div>
              <div className="info-tile"><small>Prize pool</small><b>{pool > 0 ? formatINR(pool) : '—'}</b></div>
              <div className="info-tile"><small>Slots</small><b>{tournament.joined_count}<em>/{tournament.total_slots}</em></b></div>
              <div className="info-tile"><small>Starts</small><b className="smaller">{formatDateTime(tournament.start_time)}</b></div>
            </div>
            <div className="detail-slots">
              <div className="between">
                <span>Slots filled</span>
                <b>{Math.round((tournament.joined_count / tournament.total_slots) * 100)}%</b>
              </div>
              <Progress value={tournament.joined_count} total={tournament.total_slots} />
              <small>{Math.max(0, tournament.total_slots - tournament.joined_count)} slots left · slot number is assigned randomly on join.</small>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Prize details</h2>
              <Badge tone="info">Auto calculated</Badge>
            </div>
            <div className="payout-grid">
              <div className="payout-item winner">
                <span><Trophy size={17} /> Winner prize</span>
                <strong>{pool > 0 ? formatINR(winnerAmount) : '—'}</strong>
              </div>
              <div className="payout-item">
                <span><Users size={17} /> {isUserTournament ? 'Creator share' : 'Organiser'}</span>
                <strong>{pool > 0 ? formatINR(orgAmount) : '—'}</strong>
              </div>
              {!isUserTournament && (
                <>
                  <div className="payout-item">
                    <span><ShieldCheck size={17} /> Scam checker</span>
                    <strong>{pool > 0 ? formatINR(chkAmount) : '—'}</strong>
                  </div>
                  <div className="payout-item">
                    <span><Sparkles size={17} /> Platform</span>
                    <strong>{pool > 0 ? formatINR(admAmount) : '—'}</strong>
                  </div>
                </>
              )}
            </div>
            <div className="payout-note">
              <Info size={14} />
              Pool = {tournament.entry_fee === 0 ? 'FREE tournament' : `${formatINR(tournament.entry_fee)} × ${tournament.joined_count} filled slots`} = <b>{formatINR(pool)}</b>.{' '}
              {isUserTournament
                ? `Winner receives ${winnerShare}% and the creator receives ${100 - winnerShare}%. ${adminOnlyVerify ? 'This match is admin-verified (no checker share).' : ''} `
                : `Winner ${winnerShare}% · organiser ${orgShare}% · checker ${chkShare}% · platform ${admShare}%. `}
              {prizeHoldHours > 0 ? `Winner prize unlocks after ${prizeHoldHours} hours.` : 'Winner prize is credited instantly.'}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2>Rules</h2></div>
            <div className="rules-body">
              <pre>{tournament.rules || 'Organiser has not added custom rules. Play fair and follow the room instructions.'}</pre>
              {tournament.custom_rules && (
                <>
                  <h4>Custom organiser rules</h4>
                  <pre>{tournament.custom_rules}</pre>
                </>
              )}
            </div>
            <div className="rule-chips">
              <span><ShieldCheck size={13} /> {adminOnlyVerify ? 'Admin verification' : 'Independent checker approval'}</span>
              <span><Clock size={13} /> Result within {resultDeadlineHours}h of start</span>
              <span><Wallet size={13} /> {prizeHoldHours > 0 ? `Prize hold ${prizeHoldHours}h` : 'Prize credited instantly'}</span>
            </div>
          </section>

          {privileged && data && data.participants.length > 0 && (
            <section className="card">
              <div className="card-head">
                <h2>Joined players <span className="count-pill">{data.participants.length}/{tournament.total_slots}</span></h2>
                {isOwner && <Badge tone="muted">{data.participants.filter(p=>p.checked_in).length}/{data.participants.length} checked</Badge>}
              </div>
              <div className="player-list">
                {(isOwner
                  ? Array.from({ length: tournament.total_slots }, (_, i) => {
                      const slotNo = i + 1
                      const p = data.participants.find(pp => pp.slot_no === slotNo)
                      return { slotNo, p: p ?? null }
                    })
                  : data.participants.sort((a,b) => a.slot_no - b.slot_no).map(p => ({ slotNo: p.slot_no, p }))
                ).map(({ slotNo, p }) => {
                  const toggleCheck = async () => {
                    if (!p || !isOwner || !checkInOpen || matchBusy === p.id) return
                    const next = !p.checked_in
                    setMatchBusy(p.id)
                    try {
                      await organiserSetCheckin(p.id, next)
                      setData((prev) => prev ? { ...prev, participants: prev.participants.map((x) => x.id === p.id ? { ...x, checked_in: next } : x) } : prev)
                    } catch (err) {
                      toast(errorMessage(err), 'error')
                    } finally {
                      setMatchBusy(null)
                    }
                  }
                  return (
                  <div className={cn('player-row', isOwner && p && p.checked_in && 'checked-row')} key={p?.id ?? `slot-${slotNo}`}>
                    <span className="slot-no">#{slotNo}</span>
                    {p ? (
                      <>
                        <Avatar name={p.username ?? p.ign} size={32} />
                        <div className="player-main">
                          <b className={cn(isOwner && checkInOpen && 'clickable-name', p.checked_in && 'name-checked')} onClick={toggleCheck}>
                            {p.ign}
                          </b>
                          <small>@{p.username ?? p.user_id.slice(0, 6)}</small>
                          <small className="player-uid-line">UID: {p.game_uid}</small>
                        </div>
                        {isOwner && (
                          <button
                            type="button"
                            className={cn('check-pill', p.checked_in && 'done')}
                            disabled={matchBusy === p.id || !checkInOpen}
                            onClick={toggleCheck}
                            aria-label={p.checked_in ? 'Uncheck player' : 'Check player'}
                            title={p.checked_in ? 'Checked (tap to undo)' : 'Tick to check player'}
                          >
                            {matchBusy === p.id ? '...' : (p.checked_in ? '✓ Checked' : 'Tick')}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="player-main empty-slot">
                        <b>Empty slot</b>
                        <small>Not joined</small>
                      </div>
                    )}
                  </div>
                )})}
              </div>
            </section>
          )}

          {privileged && (tournament.proof_video_url || tournament.proof_screenshot_url) && (
            <section className="card">
              <div className="card-head"><h2>Submitted proof</h2><Badge tone="warn">{adminOnlyVerify ? 'Admin verification' : 'Checker verification'}</Badge></div>
              <div className="proof-box">
                {proofUrl ? (
                  <a href={proofUrl} target="_blank" rel="noreferrer" className="proof-thumb">
                    <img src={proofUrl} alt="Winner proof" />
                    <span><ImageIcon size={15} /> Open screenshot</span>
                  </a>
                ) : (
                  <div className="proof-thumb placeholder"><ImageIcon size={22} /><span>Screenshot</span></div>
                )}
                <div className="proof-info">
                  <b>Winner: {tournament.winner?.username ?? '—'}</b>
                  <span>Submitted {formatDateTime(tournament.result_submitted_at)}</span>
                  {tournament.proof_video_url && (
                    proofVideoUrl ? (
                      <a href={proofVideoUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                        <PlayCircle size={16} /> Open full recording
                      </a>
                    ) : (
                      <span className="muted-note"><PlayCircle size={14} /> Video processing…</span>
                    )
                  )}
                  {tournament.result_note && <p>{tournament.result_note}</p>}
                </div>
              </div>
              {(tournament.status === 'awaiting_verification' || tournament.status === 'disputed') && (checkerOn || adminOn) && !isOwner && (adminOn || !adminOnlyVerify) && (
                <Link to={adminOn ? `/admin/tournaments?focus=${tournament.id}` : `/checker/review/${tournament.id}`} className="btn btn-primary btn-sm">
                  <ShieldCheck size={16} /> {adminOn ? 'Go to Admin Tournaments to verify' : 'Review & verify'}
                </Link>
              )}
            </section>
          )}

          {data && data.payouts.length > 0 && (
            <section className="card">
              <div className="card-head"><h2>Payouts</h2><Badge tone="success">Credited</Badge></div>
              <div className="payout-list">
                {data.payouts.map((p) => (
                  <div key={p.id} className="payout-row">
                    <span className={`payout-role role-${p.role}`}>{p.role}</span>
                    <b>@{p.username ?? '—'}</b>
                    <strong>{formatINR(p.amount)}</strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <div className="card-head"><h2>Match timeline</h2></div>
            <div className="timeline">
              <div className="tl-item done">
                <span /><div><b>Tournament created</b><small>{formatDateTime(tournament.created_at)}</small></div>
              </div>
              <div className={cn('tl-item', (tournament.joined_count > 0 || started) && 'done')}>
                <span /><div><b>Joining open</b><small>{tournament.joined_count} of {tournament.total_slots} slots filled</small></div>
              </div>
              <div className={cn('tl-item', (started || secondsToStart <= revealMin * 60) && 'done')}>
                <span /><div><b>Room details unlock</b><small>{revealMin} minute{revealMin === 1 ? '' : 's'} before start</small></div>
              </div>
              <div className={cn('tl-item', started && 'done')}>
                <span /><div><b>Match starts</b><small>{formatDateTime(tournament.start_time)}</small></div>
              </div>
              <div className={cn('tl-item', tournament.result_submitted_at && 'done')}>
                <span /><div><b>Winner proof submitted</b><small>{tournament.result_submitted_at ? formatDateTime(tournament.result_submitted_at) : `Within ${resultDeadlineHours} hour${resultDeadlineHours === 1 ? '' : 's'} of start`}</small></div>
              </div>
              <div className={cn('tl-item', tournament.verified_at && 'done')}>
                <span /><div><b>{adminOnlyVerify ? 'Admin approved' : 'Checker approved'}</b><small>{tournament.verified_at ? formatDateTime(tournament.verified_at) : (adminOnlyVerify ? 'Admin verification' : 'Independent verification')}</small></div>
              </div>
            </div>
          </section>
        </div>

        <aside className="detail-side">
          {joined && tournament.my_entry ? (
            <section className="card join-card joined">
              <span className="join-icon"><Ticket size={22} /></span>
              <h2>You&apos;re in</h2>
              <p>Your random slot is confirmed. Be ready before the match starts.</p>
              <div className="slot-badge"><small>Your slot</small><b>#{tournament.my_entry.slot_no}</b></div>
              <div className="joined-meta">
                <span>IGN <b>{tournament.my_entry.ign}</b></span>
                <span>UID <b>{tournament.my_entry.game_uid}</b></span>
              </div>
              <Link to="/app/tournaments" className="btn btn-ghost btn-sm">Find another match</Link>
            </section>
          ) : (
            <section className="card join-card">
              <div className="join-price">
                <small>Entry fee</small>
                <b>{tournament.entry_fee === 0 ? 'FREE' : formatINR(tournament.entry_fee)}</b>
              </div>
              <div className="join-balance">
                <span>Wallet</span>
                <b>{formatINR(wallet.balance)}</b>
              </div>
              {canJoinNow ? (
                <>
                  {settings?.maintenance_mode && <Alert tone="warn">Joining is paused for maintenance.</Alert>}
                  {!canAfford && tournament.entry_fee > 0 && (
                    <Alert tone="warn" title="Balance low">Add money first to join this tournament.</Alert>
                  )}
                  <Button block size="lg" onClick={openJoin} disabled={!canAfford && tournament.entry_fee > 0} icon={Ticket}>
                    {tournament.entry_fee === 0 ? 'Join free' : `Join for ${formatINR(tournament.entry_fee)}`}
                  </Button>
                  <small className="muted-note">Joining closes at start time.</small>
                  <Link to="/app/wallet?tab=deposit" className="btn btn-ghost btn-sm btn-block">
                    <Plus size={15} /> Add money to wallet
                  </Link>
                </>
              ) : (
                <Button block disabled>
                  {joined
                    ? 'Already joined'
                    : banned
                      ? 'Account restricted'
                      : settings?.maintenance_mode
                        ? 'Maintenance mode'
                        : tournament.status === 'completed'
                          ? 'Match completed'
                          : tournament.status === 'cancelled'
                            ? 'Cancelled'
                            : tournament.joined_count >= tournament.total_slots
                              ? 'Slots full'
                              : secondsToStart <= 0
                                ? 'Joining closed'
                                : 'Joining unavailable'}
                </Button>
              )}
              <ul className="join-points">
                <li><CheckCircle2 size={14} /> Random slot number</li>
                <li><CheckCircle2 size={14} /> Room details {revealMin} min before</li>
                <li><CheckCircle2 size={14} /> Entry refunded if cancelled</li>
              </ul>
            </section>
          )}

          <section className="card room-card">
            <div className="card-head">
              <h2>Room details</h2>
              {creds.data?.revealed ? <Badge tone="success" dot>Unlocked</Badge> : <Badge tone="muted"><Lock size={11} /> Locked</Badge>}
              {(isOwner || adminOn || joined) && (
                <Button size="sm" variant="ghost" onClick={() => setRevealTick((v) => v + 1)}>Check now</Button>
              )}
            </div>
            {joined ? (
              creds.loading ? (
                <p className="muted-note">Checking room details…</p>
              ) : creds.data?.revealed && creds.data.room_id ? (
                <div className="room-box">
                  {tournament.my_entry?.slot_no && (
                    <div className="room-field">
                      <span>Your Slot</span>
                      <b>#{tournament.my_entry.slot_no}</b>
                      <CopyButton value={String(tournament.my_entry.slot_no)} />
                    </div>
                  )}
                  <div className="room-field">
                    <span>Room ID</span>
                    <b>{creds.data.room_id}</b>
                    <CopyButton value={creds.data.room_id} />
                  </div>
                  <div className="room-field">
                    <span>Password</span>
                    <b>{creds.data.room_pass}</b>
                    <CopyButton value={creds.data.room_pass ?? ''} />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    block
                    onClick={() => {
                      const text = `Slot: #${tournament.my_entry?.slot_no ?? '-'}\nRoom ID: ${creds.data?.room_id ?? ''}\nPassword: ${creds.data?.room_pass ?? ''}`
                      navigator.clipboard.writeText(text).then(() => success('Room details copied.')).catch(() => {})
                    }}
                  >
                    Copy all details
                  </Button>
                  <small>Do not share these details. Sharing can get you banned.</small>
                </div>
              ) : (
                <div className="room-locked">
                  <span><Lock size={22} /></span>
                  <b>Unlocks {revealMin} min before start</b>
                  <Countdown target={revealAt} className="big-countdown" />
                  <small>{formatDateTime(revealAt)}</small>
                  {isOwner && (
                    <Button size="sm" variant="outline" onClick={() => setCredForm(true)}>{creds.data?.room_id ? 'Edit room details' : 'Add room details'}</Button>
                  )}
                </div>
              )
            ) : (
              <div className="room-locked">
                <span><Lock size={22} /></span>
                <b>{isOwner ? 'You are the organiser' : 'Join to see room details'}</b>
                <small>{isOwner ? 'Add room ID and password before 10 minutes before start.' : 'Only joined players can view the room ID and password.'}</small>
                {isOwner && canEditCreds && (
                  <Button size="sm" variant="outline" onClick={() => setCredForm(true)}>Add room details</Button>
                )}
              </div>
            )}
          </section>

          {isOwner && (
            <section className="card organiser-controls">
              <div className="card-head"><h2>Organiser controls</h2><Badge tone="brand">Host</Badge></div>
              <div className="oc-note">
                <ShieldAlert size={14} /> Check players from 10 minutes before start. Start button becomes active at start time and you can start until 5 minutes after start time.
              </div>
              {!tournament.started_at && ['upcoming','full'].includes(tournament.status) && (
                <div className="start-timer-box">
                  <div>
                    <span className="start-timer-label">{secondsToStart > 0 ? 'Starts in' : 'Start window is open'}</span>
                    <small>{formatDateTime(tournament.start_time)}</small>
                  </div>
                  <Countdown target={tournament.start_time} />
                </div>
              )}
              {tournament.started_at && (
                <div className="start-timer-box live">
                  <div>
                    <span className="start-timer-label">Match started</span>
                    <small>{formatDateTime(tournament.started_at)}</small>
                  </div>
                  {!tournament.ended_at ? <span className="live-pill"><span className="live-dot" /> LIVE</span> : <span className="live-pill ended">Ended</span>}
                </div>
              )}
              {joinPassword.data && (
                <div className="room-field" style={{marginBottom:8}}>
                  <span>Join password</span>
                  <b>{joinPassword.data}</b>
                  <CopyButton value={joinPassword.data} />
                </div>
              )}
              {!['completed','cancelled'].includes(tournament.status) && (
                <Button size="sm" variant="outline" block loading={matchBusy==='boost'} onClick={async () => {
                  setMatchBusy('boost')
                  try {
                    const res = await promoteTournament(tournament.id)
                    const mins = res.minutes ?? settings?.tournament_promotion_minutes ?? 30
                    success(`Boosted! Top for ${mins} minutes (until ${new Date(res.ends_at).toLocaleTimeString()}).`)
                    await reload()
                  } catch (err) {
                    toast(errorMessage(err), 'error')
                  } finally {
                    setMatchBusy(null)
                  }
                }}>
                  Boost to top (₹{settings?.tournament_promotion_fee ?? 10} / {settings?.tournament_promotion_minutes ?? 30} min)
                </Button>
              )}
              {showDetailsCountdown && (
                <Alert tone="warn" title="Add room details now">
                  Room ID/password must be added before 10 minutes of start time. Time left: <b>{Math.floor(detailsDeadlineSeconds / 60)}:{String(detailsDeadlineSeconds % 60).padStart(2,'0')}</b>. If not added, match will be auto-cancelled and refunded.
                </Alert>
              )}
              <Button size="sm" variant="outline" block disabled={!canEditCreds && !['completed','cancelled'].includes(tournament.status)} onClick={() => setCredForm(true)}>
                <LockOpen size={15} /> {creds.data?.room_id ? 'Edit room details' : 'Add room details'}
              </Button>
              {!canEditCreds && !['completed','cancelled'].includes(tournament.status) && <small className="muted-note">Editing locked (deadline: 10 minutes before start).</small>}
              {!tournament.started_at && ['upcoming','full'].includes(tournament.status) && (
                <>
                  <Button size="sm" variant="primary" block loading={matchBusy==='start'} disabled={!canStartNow} onClick={async () => {
                    setMatchBusy('start')
                    try { await organiserStartMatch(tournament.id); success('Match started.'); await reload() } catch (err) { toast(errorMessage(err), 'error') } finally { setMatchBusy(null) }
                  }}>
                    <PlayCircle size={15} /> Start match
                  </Button>
                  {!hasRoomDetails && (
                    <small className="muted-note">Add room ID and password first. Match cannot start without full room details.</small>
                  )}
                  {hasRoomDetails && !startWindowOpen && (
                    <small className="muted-note">Start button will be available in the match start window.</small>
                  )}
                </>
              )}
              {tournament.status === 'live' && !tournament.ended_at && (
                <Button size="sm" variant="outline" block loading={matchBusy==='end'} onClick={async () => {
                  setMatchBusy('end')
                  try { await organiserEndMatch(tournament.id); success('Match ended. Now submit the winner.'); await reload() } catch (err) { toast(errorMessage(err), 'error') } finally { setMatchBusy(null) }
                }}>
                  <CheckCircle2 size={15} /> End match
                </Button>
              )}
              <Button size="sm" variant="outline" block onClick={() => setResultOpen(true)} disabled={!resultSubmitOpen}>
                <Medal size={15} /> {tournament.result_submitted_at ? 'Resubmit winner & proof' : 'Submit winner & proof'}
              </Button>
              {!resultSubmitOpen && tournament.started_at && !tournament.ended_at && (
                <small className="muted-note">End the match first, then submit the winner and proof.</small>
              )}
              {tournament.started_at && tournament.ended_at && Date.now() > resultBaseMs + resultDeadlineHours * 3600_000 && (
                <small className="muted-note">Result submission window ({resultDeadlineHours}h) has closed.</small>
              )}
              <Button size="sm" variant="danger" block onClick={() => setCancelOpen(true)} disabled={['completed', 'cancelled'].includes(tournament.status)}>
                <XCircle size={15} /> Cancel & refund
              </Button>
              {canReportUnfair && (
                <Button size="sm" variant="outline" block onClick={() => { setReportPlayer(''); setReportReason(''); setReportPenalise(false); setReportOpen(true) }}>
                  <Flag size={15} /> Report unfair play
                </Button>
              )}
              <small className="oc-hint">If start is not pressed within {startGraceMin} minute{startGraceMin === 1 ? '' : 's'} of start time, the match auto-cancels and refunds players. Results must be submitted within {resultDeadlineHours} hour{resultDeadlineHours === 1 ? '' : 's'} of match start.</small>
            </section>
          )}

          {(adminOn || checkerOn) && !isOwner && (adminOn || !adminOnlyVerify) && ['awaiting_verification', 'disputed'].includes(tournament.status) && (
            <Link to={adminOn ? `/admin/tournaments?focus=${tournament.id}` : `/checker/review/${tournament.id}`} className="card checker-link">
              <span><ShieldCheck size={22} /></span>
              <div><b>Waiting for verification</b><small>{adminOnlyVerify && adminOn ? 'Review proof as admin (admin-only verification)' : 'Review proof as an independent checker'}</small></div>
              <ExternalLink size={16} />
            </Link>
          )}

          {tournament.status === 'completed' && tournament.winner && (
            <section className="card winner-card">
              <span className="winner-crown"><Trophy size={22} /></span>
              <small>Winner</small>
              <b>@{tournament.winner.username}</b>
              <strong>{formatINR(tournament.payout_total ? (tournament.payout_total * winnerShare) / 100 : winnerAmount)}</strong>
              <span className="muted-note">{prizeHoldHours > 0 ? `Prize held ${prizeHoldHours}h before withdrawal` : 'Prize credited immediately'}</span>
            </section>
          )}

          {canReportUnfair && !isOwner && (adminOn || checkerCanReport) && (
            <section className="card support-card">
              <LifeBuoyIcon />
              <div>
                <b>Report unfair play</b>
                <small>Ban a cheating player (within {reportWindowHours} hours of match end).</small>
              </div>
              <Button size="sm" variant="danger" onClick={() => { setReportPlayer(''); setReportReason(''); setReportPenalise(false); setReportOpen(true) }}>Report</Button>
            </section>
          )}
          <section className="card support-card">
            <LifeBuoyIcon />
            <div>
              <b>Something wrong?</b>
              <small>Report fake proof, late room details or abusive behaviour.</small>
            </div>
            <Link to="/app/support" className="btn btn-ghost btn-sm">Report</Link>
          </section>
        </aside>
      </div>

      <Modal
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        title="Confirm your slot"
        sub={`${tournament.game?.name} · ${tournament.mode} · ${tournament.team_type}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setJoinOpen(false)}>Cancel</Button>
            <Button onClick={doJoin} loading={joinBusy}>{tournament.entry_fee === 0 ? 'Join free' : `Pay ${formatINR(tournament.entry_fee)} & join`}</Button>
          </>
        }
      >
        <form onSubmit={doJoin} className="form">
          {joinError && <Alert tone="danger">{joinError}</Alert>}
          <div className="fee-summary">
            <div><span>Entry fee</span><b>{tournament.entry_fee === 0 ? 'FREE' : formatINR(tournament.entry_fee)}</b></div>
            <div><span>Wallet available</span><b>{formatINR(wallet.balance)}</b></div>
            <div><span>After joining</span><b>{formatINR(Math.max(0, wallet.balance - tournament.entry_fee))}</b></div>
          </div>
          <Field label="In-game name" hint="Exactly as it appears in the game">
            <Input value={ign} onChange={(e) => setIgn(e.target.value)} placeholder="e.g. ShadowFF" maxLength={24} />
          </Field>
          <Field label="Game UID" hint="Used by the organiser to invite/verify you">
            <Input value={uid} onChange={(e) => setUid(e.target.value)} placeholder="e.g. 1234567890" maxLength={32} />
          </Field>

          <Alert tone="info">
            Your slot number is assigned randomly. The entry fee is deducted immediately and refunded automatically if the match is cancelled.
          </Alert>
        </form>
      </Modal>

      <Modal
        open={credForm}
        onClose={() => setCredForm(false)}
        title="Room ID & password"
        sub={`Players will see room details ${revealMin} minute${revealMin === 1 ? '' : 's'} before start. Room details can be added or edited until ${revealMin} minutes before start.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCredForm(false)}>Cancel</Button>
            <Button onClick={saveCredentials} loading={credBusy}>Save room details</Button>
          </>
        }
      >
        <form onSubmit={saveCredentials} className="form">
          <Field label="Room ID">
            <Input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="Room ID" maxLength={80} />
          </Field>
          <Field label="Room password">
            <Input value={roomPass} onChange={(e) => setRoomPass(e.target.value)} placeholder="Password" maxLength={80} />
          </Field>
          <Alert tone="warn">Never share these details publicly. Leaked rooms can be cancelled.</Alert>
        </form>
      </Modal>

      <Modal
        open={credsOpen}
        onClose={() => setCredsOpen(false)}
        title="Room details unlocked"
        sub={tournament.title}
        footer={<Button onClick={() => setCredsOpen(false)}>Got it</Button>}
      >
        <div className="room-box">
          {tournament.my_entry?.slot_no && (
            <div className="room-field">
              <span>Your Slot</span>
              <b>#{tournament.my_entry.slot_no}</b>
              <CopyButton value={String(tournament.my_entry.slot_no)} />
            </div>
          )}
          <div className="room-field">
            <span>Room ID</span>
            <b>{creds.data?.room_id}</b>
            <CopyButton value={creds.data?.room_id ?? ''} />
          </div>
          <div className="room-field">
            <span>Password</span>
            <b>{creds.data?.room_pass}</b>
            <CopyButton value={creds.data?.room_pass ?? ''} />
          </div>
          <Button
            size="sm"
            variant="outline"
            block
            onClick={() => {
              const text = `Slot: #${tournament.my_entry?.slot_no ?? '-'}\nRoom ID: ${creds.data?.room_id ?? ''}\nPassword: ${creds.data?.room_pass ?? ''}`
              navigator.clipboard.writeText(text).then(() => success('Room details copied.')).catch(() => {})
            }}
          >
            Copy all details
          </Button>
          <Alert tone="warn">Join the room on time. Sharing room details with anyone else can get you banned.</Alert>
        </div>
      </Modal>

      <Modal
        open={resultOpen}
        onClose={() => setResultOpen(false)}
        title="Submit winner & proof"
        sub={`${adminOnlyVerify ? 'An admin will verify this.' : 'A scam checker will verify this.'} Submit within ${resultDeadlineHours} hour${resultDeadlineHours === 1 ? '' : 's'} of match start (by ${formatDateTime(resultDeadlineAt)}).`}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResultOpen(false)}>Cancel</Button>
            <Button onClick={doSubmitResult} loading={resultBusy} icon={ShieldCheck}>Submit for verification</Button>
          </>
        }
      >
        <form onSubmit={doSubmitResult} className="form">
          <Field label="Winner">
            <Select value={winnerId} onChange={(e) => setWinnerId(e.target.value)}>
              <option value="">Choose the winning player</option>
              {data?.participants.map((p) => (
                <option key={p.id} value={p.user_id}>#{p.slot_no} · {p.ign} · UID {p.game_uid}</option>
              ))}
            </Select>
          </Field>
          <Field label="Full match screen recording (video file)" hint="Upload the complete match recording file.">
            <label className="file-drop">
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
              />
              <ImageIcon size={20} />
              <span>{videoFile ? videoFile.name : 'Tap to upload video file'}</span>
            </label>
          </Field>
          <Field label="Winner screenshot" hint="JPG/PNG showing the winning screen and game UID.">
            <label className="file-drop">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              />
              <ImageIcon size={20} />
              <span>{proofFile ? proofFile.name : 'Tap to upload screenshot'}</span>
            </label>
          </Field>
          <Field label={adminOnlyVerify ? 'Note for admin (optional)' : 'Note for checker (optional)'}>
            <Textarea value={resultNote} onChange={(e) => setResultNote(e.target.value)} rows={3} placeholder={adminOnlyVerify ? 'Anything the admin should know' : 'Anything the checker should know'} maxLength={2000} />
          </Field>
          <Alert tone="warn">
            {isUserTournament
              ? 'Fake screenshots, another match\'s recording or collusion can lead to a ban and forfeiture. User-created tournaments do not add organiser strikes. Admin can audit this submission.'
              : 'Fake screenshots, another match\'s recording or collusion leads to a strike and possible ban. Admin can audit this submission.'}
          </Alert>
        </form>
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this tournament?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>Keep tournament</Button>
            <Button variant="danger" onClick={doCancel} loading={cancelBusy}>Cancel & refund everyone</Button>
          </>
        }
      >
        <div className="form">
          <Alert tone="danger" title="This cannot be undone">
            {isUserTournament
              ? 'Every joined player is refunded automatically. User-created tournaments do not add organiser strikes or deduct points.'
              : 'Every joined player is refunded automatically. You receive an organiser strike and lose 10 points.'}
          </Alert>
          <Field label="Reason">
            <Textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3} placeholder="e.g. not enough players, room issue" maxLength={500} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report unfair play"
        sub="Ban a cheating player. Other players will be refunded if applicable."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReportOpen(false)}>Close</Button>
            <Button variant="danger" onClick={doReport} loading={reportBusy}>Report & ban player</Button>
          </>
        }
      >
        <form onSubmit={doReport} className="form">
          <Field label="Player">
            <Select value={reportPlayer} onChange={(e) => setReportPlayer(e.target.value)}>
              <option value="">Select player</option>
              {data?.participants.filter(p => p.user_id !== tournament.organiser_id).map((p) => (
                <option key={p.id} value={p.user_id}>#{p.slot_no} · {p.ign} (@{p.username ?? 'user'})</option>
              ))}
            </Select>
          </Field>
          <Field label="Reason">
            <Textarea value={reportReason} onChange={(e) => setReportReason(e.target.value)} rows={3} placeholder="Describe the unfair play/hacking" maxLength={500} />
          </Field>
          {adminOn && !isUserTournament && (
            <label style={{display:'flex', gap:8, alignItems:'center', fontSize:13}}>
              <input type="checkbox" checked={reportPenalise} onChange={e=>setReportPenalise(e.target.checked)} /> Also add a strike to the organiser
            </label>
          )}
          <Alert tone="warn">This action bans the selected player permanently and may refund other players.</Alert>
        </form>
      </Modal>
    </div>
  )
}

function LifeBuoyIcon() {
  return <Flag size={20} />
}
