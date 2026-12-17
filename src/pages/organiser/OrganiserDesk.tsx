import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Clock,
  Gauge,
  HandCoins,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getMyTransactions, getTournaments } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import { Alert, Badge, Button, Empty, PageHead, Spinner, StatCard, StatusBadge } from '../../components/ui'
import { TournamentRow } from '../../components/TournamentCard'
import { formatDateTime, formatINR } from '../../lib/utils'

export function OrganiserDesk() {
  const { profile, wallet, settings } = useAuth()
  const resultHours = settings?.org_result_deadline_hours ?? settings?.result_deadline_hours ?? 6
  const revealMin = settings?.org_room_reveal_minutes ?? settings?.room_reveal_minutes_before_start ?? 5
  const startGraceMin = settings?.org_start_grace_minutes ?? 5
  const { data, loading, error } = useAsync(async () => {
    if (!profile) return null
    const [tournaments, txns] = await Promise.all([
      getTournaments({ organiserId: profile.id, limit: 100 }),
      getMyTransactions(profile.id, 120),
    ])
    return { tournaments, txns }
  }, [profile?.id])

  const stats = useMemo(() => {
    const list = data?.tournaments ?? []
    const active = list.filter((t) => ['upcoming', 'full', 'live'].includes(t.status))
    const verify = list.filter((t) => ['awaiting_verification', 'disputed'].includes(t.status))
    const completed = list.filter((t) => t.status === 'completed')
    const earnings = (data?.txns ?? []).filter((t) => t.kind === 'organiser_share').reduce((s, t) => s + t.amount, 0)
    const pool = completed.reduce((s, t) => s + t.entry_fee * t.joined_count, 0)
    return { list, active, verify, completed, earnings, pool }
  }, [data])

  if (loading) {
    return (
      <div className="stack">
        <PageHead title="Organiser desk" sub="Loading your tournaments…" />
        <Spinner label="Opening organiser tools" />
      </div>
    )
  }

  return (
    <div className="stack">
      <PageHead
        title="Organiser desk"
        sub="Host matches, share room details and submit winner proof."
        right={
          <Link to="/organiser/create" className="btn btn-primary btn-sm">
            <PlusCircle size={16} /> Create tournament
          </Link>
        }
      />

      {error && <Alert tone="danger" title="Could not load organiser data">{error}</Alert>}
      {profile && profile.strikes > 0 && (
        <Alert tone="warn" title={`${profile.strikes} organiser strike${profile.strikes > 1 ? 's' : ''}`}>
          A strike is added for cancelling, missing the start window or having proof rejected. Three strikes remove organiser access and deduct 30 points.
        </Alert>
      )}
      <Alert tone="info" title="Result deadline is automatic">
        Submit the winner and full recording within {resultHours} hour{resultHours === 1 ? '' : 's'} of match start (set by admin). If missed, the match may be cancelled and entry fees refunded automatically.
      </Alert>

      <div className="stat-grid">
        <StatCard label="Active tournaments" value={stats.active.length} icon={Gauge} tone="brand" sub="Upcoming, full or live" />
        <StatCard label="Awaiting checker" value={stats.verify.length} icon={ShieldCheck} tone="gold" sub="Proof under review" />
        <StatCard label="Completed" value={stats.completed.length} icon={CheckCircle2} tone="green" sub="Settled matches" />
        <StatCard label="Organiser earnings" value={formatINR(stats.earnings)} icon={HandCoins} tone="blue" sub="Auto calculated from matches" />
      </div>

      <div className="organiser-layout">
        <div className="organiser-main">
          <section>
            <div className="section-line">
              <h2>Your tournaments</h2>
              <Link to="/organiser/create">Create new <PlusCircle size={14} /></Link>
            </div>
            {stats.list.length ? (
              <div className="t-row-list">
                {stats.list.map((t) => (
                  <TournamentRow
                    key={t.id}
                    tournament={t}
                    right={
                      <span className="row-action">
                        <StatusBadge status={t.status} />
                        <ArrowRight size={15} />
                      </span>
                    }
                  />
                ))}
              </div>
            ) : (
              <Empty
                icon={Trophy}
                title="No tournaments yet"
                text="Create your first tournament. Choose a game, slots, entry fee and start time (at least 15 minutes ahead)."
                action={<Link to="/organiser/create" className="btn btn-primary">Create tournament</Link>}
              />
            )}
          </section>

          {stats.verify.length > 0 && (
            <section className="card">
              <div className="card-head">
                <h2><ShieldAlert size={17} /> Needs your attention</h2>
                <Badge tone="warn">{stats.verify.length}</Badge>
              </div>
              <div className="attention-list">
                {stats.verify.map((t) => (
                  <Link key={t.id} to={`/app/tournaments/${t.id}`} className="attention-row">
                    <span className="attention-icon"><Clock size={17} /></span>
                    <div>
                      <b>{t.title}</b>
                      <small>
                        {t.status === 'disputed'
                          ? `Result rejected — ${t.rejection_reason ?? 'see details'}`
                          : t.result_submitted_at
                            ? `Submitted ${formatDateTime(t.result_submitted_at)} · waiting for checker`
                            : `Submit winner + full recording before the ${resultHours}-hour limit`}
                      </small>
                    </div>
                    <ArrowRight size={16} />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="organiser-side">
          <section className="card">
            <div className="card-head"><h2><Clock size={17} /> What to do and when</h2></div>
            <div className="organiser-steps">
              <div><span>1</span><b>After creating the match</b><small>Players can join as soon as the tournament is published.</small></div>
              <div><span>2</span><b>Before start</b><small>Add the room ID and password. Players will see them {revealMin} minute{revealMin === 1 ? '' : 's'} before start (set by admin).</small></div>
              <div><span>3</span><b>When the match starts</b><small>Start the match within {startGraceMin} minute{startGraceMin === 1 ? '' : 's'} of start time. Late start auto-cancels and refunds.</small></div>
              <div><span>4</span><b>After the match ends</b><small>Submit the winner, winner screenshot, and full recording within {resultHours} hour{resultHours === 1 ? '' : 's'} of match start.</small></div>
              <div><span>5</span><b>Checker verification</b><small>An independent checker will review the proof. Prize money settles automatically after approval.</small></div>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2><Banknote size={17} /> Earning preview</h2></div>
            <div className="breakdown">
              <div><span>Wallet balance</span><b>{formatINR(wallet.balance)}</b></div>
              <div><span>Completed pool</span><b>{formatINR(stats.pool)}</b></div>
              <div className="total"><span>Total earnings (automatic)</span><b>{formatINR(stats.earnings)}</b></div>
            </div>
            <div className="breakdown-note">
              <Users size={13} /> Earnings are calculated automatically for every completed match.
            </div>
            <Link to="/app/history" className="btn btn-ghost btn-sm btn-block">View earnings history</Link>
          </section>

          <section className="card">
            <div className="card-head"><h2><CalendarClock size={17} /> Important rules</h2></div>
            <ul className="side-list">
              <li><span>Minimum start lead</span><b>{settings?.org_min_start_lead_minutes ?? 10} min</b></li>
              <li><span>Result deadline</span><b>{resultHours} h</b></li>
              <li><span>Wrong proof / cancellation</span><b>Strike added</b></li>
              <li><span>3 strikes</span><b>Organiser access removed</b></li>
            </ul>
            <p className="small-copy">Do not take payments outside the app. Only in-app payments are protected.</p>
          </section>

          <section className="card tips-card">
            <ShieldCheck size={20} />
            <div>
              <b>Proof tips</b>
              <small>Show the winning screen with the game UID clearly visible. The recording must cover the full match, not just the final seconds.</small>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
