import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FileWarning,
  ImageIcon,
  PlayCircle,
  ShieldCheck,
  Timer,
  TriangleAlert,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getCheckedTournaments, getTournaments } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import { Alert, Badge, Empty, PageHead, Spinner, StatCard, StatusBadge } from '../../components/ui'
import { TournamentRow } from '../../components/TournamentCard'
import { countdown, formatDateTime, formatINR } from '../../lib/utils'
import type { Tournament } from '../../lib/types'

export function CheckerDesk() {
  const { profile, settings } = useAuth()
  const { data, loading, error } = useAsync(async () => {
    if (!profile) return null
    const [queue, checks] = await Promise.all([
      getTournaments({ status: ['awaiting_verification', 'disputed'], limit: 100, includePrivate: true }),
      getCheckedTournaments(profile.id),
    ])
    return { queue, checks }
  }, [profile?.id])

  const resultHoursFor = (t: Tournament) =>
    t.is_user_created
      ? (settings?.user_result_deadline_hours ?? settings?.result_deadline_hours ?? 6)
      : (settings?.org_result_deadline_hours ?? settings?.result_deadline_hours ?? 6)
  const verifyExtraFor = (t: Tournament) =>
    t.is_user_created
      ? (settings?.user_verify_extra_hours ?? 1)
      : (settings?.org_verify_extra_hours ?? 1)
  const deadlineFor = (t: Tournament) => {
    const base = new Date(t.started_at ?? t.start_time).getTime() + resultHoursFor(t) * 3600_000
    const extra = t.result_submitted_at ? new Date(t.result_submitted_at).getTime() + verifyExtraFor(t) * 3600_000 : 0
    return new Date(Math.max(base, extra)).toISOString()
  }

  const stats = useMemo(() => {
    // Private tournaments and admin-only user tournaments are verified by admin; keep them out of the checker queue.
    const adminOnlyUser = Boolean(settings?.user_tournaments_admin_verify_no_checker)
    const queue = (data?.queue ?? []).filter(
      (t) => !t.is_private && !(t.is_user_created && adminOnlyUser),
    )
    const awaiting = queue.filter((t) => t.status === 'awaiting_verification')
    const disputed = queue.filter((t) => t.status === 'disputed')
    const pool = awaiting.reduce((s, t) => s + t.entry_fee * t.joined_count, 0)
    return { queue, awaiting, disputed, pool, checks: data?.checks ?? [] }
  }, [data, settings?.user_tournaments_admin_verify_no_checker])

  if (loading) {
    return (
      <div className="stack">
        <PageHead title="Scam checker desk" sub="Loading verification queue…" />
        <Spinner label="Opening checker tools" />
      </div>
    )
  }

  return (
    <div className="stack">
      <PageHead title="Scam checker desk" sub="Verify winner proof independently. Organisers can never approve their own matches." />

      {error && <Alert tone="danger" title="Could not load the checker queue">{error}</Alert>}
      <Alert tone="warn" title="Check before you approve">
        Match the winner screenshot against the game UID, confirm the recording covers the full match and check that the
        organiser is not the winner or a teammate. Rejecting an organiser-created result adds a strike to the organiser.
      </Alert>

      <div className="stat-grid">
        <StatCard label="Awaiting approval" value={stats.awaiting.length} icon={Timer} tone="gold" sub="Approve before the auto-cancel deadline" />
        <StatCard label="Rejected / disputed" value={stats.disputed.length} icon={FileWarning} tone="red" sub="Needs admin resolution" />
        <StatCard label="Proof pool pending" value={formatINR(stats.pool)} icon={ShieldCheck} tone="brand" sub="Fees tied to pending matches" />
        <StatCard label="Checked by you" value={stats.checks.length} icon={CheckCircle2} tone="green" sub="Recent approvals" />
      </div>

      <section>
        <div className="section-line">
          <h2>Verification queue</h2>
          <span className="muted-note">{stats.queue.length} match{stats.queue.length === 1 ? '' : 'es'}</span>
        </div>
        {stats.queue.length ? (
          <div className="checker-queue">
            {stats.queue.map((t) => {
              const deadline = deadlineFor(t)
              return (
                <Link to={`/checker/review/${t.id}`} key={t.id} className="checker-card">
                  <div className="checker-card-top">
                    <span className="checker-badge"><ShieldCheck size={16} /></span>
                    <StatusBadge status={t.status} />
                    <span className="checker-deadline"><Clock size={13} /> auto-cancel {countdown(deadline)}</span>
                  </div>
                  <h3>{t.title}</h3>
                  <p className="muted-note">
                    {t.game?.name} · {t.mode} · {t.team_type} · hosted by @{t.organiser?.username ?? 'organiser'}
                  </p>
                  <div className="checker-meta">
                    <span><Users size={14} /> {t.joined_count} players</span>
                    <span><ImageIcon size={14} /> screenshot {t.proof_screenshot_url ? 'ready' : 'missing'}</span>
                    <span><PlayCircle size={14} /> recording {t.proof_video_url ? 'ready' : 'missing'}</span>
                  </div>
                  <div className="checker-foot">
                    <span className="muted-note">Start {formatDateTime(t.start_time)}</span>
                    {t.status === 'disputed' ? (
                      <span className="badge badge-danger">Rejected — {t.rejection_reason?.slice(0, 40) ?? 'review'}</span>
                    ) : (
                      <span className="checker-open">Review proof <ArrowRight size={15} /></span>
                    )}
                  </div>
                </Link>
              )
            })}
          </div>
        ) : (
          <Empty
            icon={CheckCircle2}
            title="Queue is clear"
            text="No submitted results are waiting. New proof appears here instantly when an organiser submits within the configured result deadline."
          />
        )}
      </section>

      <section>
        <div className="section-line">
          <h2>Recently checked by you</h2>
          <span className="muted-note">Last {stats.checks.length} approvals</span>
        </div>
        {stats.checks.length ? (
          <div className="t-row-list">
            {stats.checks.slice(0, 12).map((t) => (
              <TournamentRow
                key={t.id}
                tournament={t}
                right={<span className="row-action"><Badge tone="success">Approved</Badge><ArrowRight size={15} /></span>}
              />
            ))}
          </div>
        ) : (
          <Empty icon={Eye} title="No approvals yet" text="Matches you approve with proof will appear here." />
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2><TriangleAlert size={17} /> What counts as fake proof?</h2></div>
        <div className="flag-grid">
          <div><b>Wrong match</b><p>Recording is from another tournament, another day or a practice room.</p></div>
          <div><b>UID mismatch</b><p>The winning screen shows a UID that is not the selected winner's registered UID.</p></div>
          <div><b>Edited screenshot</b><p>Fonts, spacing or the scoreboard look altered. Ask for the raw file.</p></div>
          <div><b>Organiser collusion</b><p>The winner is a friend, teammate or alternate account of the organiser.</p></div>
          <div><b>Partial recording</b><p>The video starts near the end and does not show the full match.</p></div>
          <div><b>Late submission</b><p>Proof is submitted after the configured result deadline (or not approved in time); the system auto-cancels and refunds.</p></div>
        </div>
      </section>

      <Alert tone="info" title="Your decision is audited">
        Every approval and rejection is logged with your username, timestamp and reason. Admin can audit the match and
        your decision at any time.
      </Alert>
    </div>
  )
}
