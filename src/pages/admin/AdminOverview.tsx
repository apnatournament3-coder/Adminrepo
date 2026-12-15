import { Link } from 'react-router-dom'
import {
  ArrowDownToLine,
  ArrowRight,
  BanknoteArrowDown,
  CircleAlert,
  Gamepad2,
  HandCoins,
  Landmark,
  ReceiptText,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  UserCog,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  adminGetAudit,
  adminGetComplaints,
  adminGetDeposits,
  adminGetWithdrawals,
  adminStats,
  getTournaments,
} from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import { Alert, Badge, Empty, PageHead, Spinner, StatCard, StatusBadge } from '../../components/ui'
import { formatDateTime, formatINR, timeAgo } from '../../lib/utils'

export function AdminOverview() {
  const { profile, settings } = useAuth()
  const { data, loading, error } = useAsync(async () => {
    const [stats, audit, deposits, withdrawals, complaints, queue] = await Promise.all([
      adminStats(),
      adminGetAudit(14),
      adminGetDeposits('pending'),
      adminGetWithdrawals('pending'),
      adminGetComplaints('open'),
      getTournaments({ status: ['awaiting_verification', 'disputed'], limit: 30 }),
    ])
    return { stats, audit, deposits, withdrawals, complaints, queue }
  }, [])

  if (loading || !data) {
    return (
      <div className="stack">
        <PageHead title="Admin overview" sub="Loading platform totals…" />
        <Spinner label="Reading wallets and audit trail" />
      </div>
    )
  }

  const s = data.stats
  const pendingMoney = data.deposits.reduce((sum, d) => sum + d.amount, 0)
  const payoutMoney = data.withdrawals.reduce((sum, w) => sum + w.amount, 0)

  return (
    <div className="stack">
      <PageHead
        title="Admin overview"
        sub={`Every rupee across all wallets · signed in as @${profile?.username}`}
        right={<Badge tone="brand"><ShieldCheck size={12} /> Admin unlocked</Badge>}
      />

      {error && <Alert tone="danger" title="Could not load admin totals">{error}</Alert>}
      {settings?.maintenance_mode && (
        <Alert tone="warn" title="Maintenance mode is on">
          New tournaments and joins are paused. Existing matches are refunded by the maintenance action. Turn it off from
          Platform settings when ready.
        </Alert>
      )}

      <section className="money-hero">
        <div className="money-hero-main">
          <span className="eyebrow">Total money in the system</span>
          <b>{formatINR(s.total_wallet)}</b>
          <p>Sum of every available balance and locked prize across all players, organisers, checkers and admin.</p>
          <div className="money-hero-chips">
            <span><Wallet size={13} /> Available {formatINR(s.total_wallet - s.held_amount)}</span>
            <span><ShieldCheck size={13} /> Locked prizes {formatINR(s.held_amount)}</span>
            <span><ReceiptText size={13} /> Entry fees collected {formatINR(s.collected_fees)}</span>
          </div>
        </div>
        <div className="money-split">
          <div className="money-split-row">
            <span><Users size={15} /> Users&apos; money</span>
            <b>{formatINR(s.user_balance)}</b>
          </div>
          <div className="money-split-row">
            <span><Gamepad2 size={15} /> Organiser money</span>
            <b>{formatINR(s.organiser_balance)}</b>
          </div>
          <div className="money-split-row">
            <span><ShieldCheck size={15} /> Checker money</span>
            <b>{formatINR(s.checker_balance)}</b>
          </div>
          <div className="money-split-row own">
            <span><Landmark size={15} /> Admin / platform share</span>
            <b>{formatINR(s.admin_balance)}</b>
          </div>
        </div>
      </section>

      <div className="stat-grid">
        <StatCard label="Pending deposits" value={formatINR(pendingMoney)} icon={ArrowDownToLine} tone="gold" sub={`${data.deposits.length} UTR request(s)`} />
        <StatCard label="Pending withdrawals" value={formatINR(payoutMoney)} icon={BanknoteArrowDown} tone="red" sub={`${data.withdrawals.length} payout request(s)`} />
        <StatCard label="Awaiting verification" value={data.queue.length} icon={ShieldCheck} tone="blue" sub="Includes disputed results" />
        <StatCard label="Open complaints" value={data.complaints.length} icon={CircleAlert} tone="brand" sub="Player support queue" />
      </div>

      <div className="admin-overview-grid">
        <section className="card">
          <div className="card-head">
            <h2><ShieldAlert size={17} /> Needs action</h2>
            <Badge tone="warn">{data.deposits.length + data.withdrawals.length + data.queue.length + data.complaints.length}</Badge>
          </div>
          <div className="action-list">
            {data.deposits.slice(0, 3).map((d) => (
              <Link to="/admin/payments" key={d.id} className="action-row">
                <span className="quick-icon green"><ArrowDownToLine size={17} /></span>
                <div><b>Deposit {formatINR(d.amount)}</b><small>@{d.username} · UTR {d.utr} · {timeAgo(d.created_at)}</small></div>
                <ArrowRight size={15} />
              </Link>
            ))}
            {data.withdrawals.slice(0, 3).map((w) => (
              <Link to="/admin/withdrawals" key={w.id} className="action-row">
                <span className="quick-icon orange"><BanknoteArrowDown size={17} /></span>
                <div><b>Withdrawal {formatINR(w.amount)}</b><small>@{w.username} · {w.upi_id} · {timeAgo(w.created_at)}</small></div>
                <ArrowRight size={15} />
              </Link>
            ))}
            {data.queue.slice(0, 3).map((t) => (
              <Link to={`/admin/tournaments?focus=${t.id}`} key={t.id} className="action-row">
                <span className="quick-icon blue"><Trophy size={17} /></span>
                <div><b>{t.title}</b><small>{t.status.replace('_', ' ')} · @{t.organiser?.username} · {formatDateTime(t.start_time)}</small></div>
                <StatusBadge status={t.status} />
              </Link>
            ))}
            {data.complaints.slice(0, 3).map((c) => (
              <Link to="/admin/complaints" key={c.id} className="action-row">
                <span className="quick-icon purple"><CircleAlert size={17} /></span>
                <div><b>{c.subject}</b><small>@{c.from_username} · {c.category} · {timeAgo(c.created_at)}</small></div>
                <ArrowRight size={15} />
              </Link>
            ))}
            {data.deposits.length + data.withdrawals.length + data.queue.length + data.complaints.length === 0 && (
              <Empty icon={ShieldCheck} title="All clear" text="No pending payments, disputes or complaints right now." />
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2><Users size={17} /> Platform roster</h2>
            <Link to="/admin/users" className="text-link">Manage <ArrowRight size={13} /></Link>
          </div>
          <div className="roster-grid">
            <div><span>Players</span><b>{s.users}</b></div>
            <div><span>Organisers</span><b>{s.organisers}</b></div>
            <div><span>Checkers</span><b>{s.checkers}</b></div>
            <div><span>Restricted</span><b className="red">{s.banned}</b></div>
            <div><span>Active matches</span><b>{s.tournaments_active}</b></div>
            <div><span>Verify queue</span><b>{s.tournaments_verify}</b></div>
          </div>
          <div className="roster-links">
            <Link to="/admin/users" className="btn btn-outline btn-sm"><UserCog size={15} /> Users & roles</Link>
            <Link to="/admin/audit" className="btn btn-ghost btn-sm"><ScrollText size={15} /> Money audit</Link>
          </div>
        </section>
      </div>

      <section className="quick-grid admin-quick">
        <Link to="/admin/payments" className="quick-tile">
          <span className="quick-icon green"><ReceiptText size={19} /></span>
          <b>Approve deposits</b>
          <small>Verify UTR + screenshot</small>
        </Link>
        <Link to="/admin/withdrawals" className="quick-tile">
          <span className="quick-icon orange"><BanknoteArrowDown size={19} /></span>
          <b>Pay withdrawals</b>
          <small>UPI ID, QR and phone</small>
        </Link>
        <Link to="/admin/tournaments" className="quick-tile">
          <span className="quick-icon blue"><Trophy size={19} /></span>
          <b>Audit matches</b>
          <small>Proof and disputes</small>
        </Link>
        <Link to="/admin/settings" className="quick-tile">
          <span className="quick-icon purple"><Wrench size={19} /></span>
          <b>Platform settings</b>
          <small>Split, UPI, maintenance</small>
        </Link>
      </section>

      <div className="admin-overview-grid">
        <section className="card">
          <div className="card-head">
            <h2><ScrollText size={17} /> Recent audit trail</h2>
            <Link to="/admin/audit" className="text-link">Full log <ArrowRight size={13} /></Link>
          </div>
          <div className="audit-list">
            {data.audit.map((a) => (
              <div className="audit-row" key={a.id}>
                <span className="audit-dot" />
                <div>
                  <b>{a.action.replace(/_/g, ' ')}</b>
                  <small>
                    @{a.actor_username} {a.target_type ? `· ${a.target_type}` : ''} · {formatDateTime(a.created_at)}
                  </small>
                </div>
                <Badge tone="muted">#{a.id}</Badge>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h2><Sparkles size={17} /> Platform share</h2></div>
          <div className="admin-share-box">
            <div><span>Winner</span><b>{settings?.winner_share ?? 40}%</b></div>
            <div><span>Organiser</span><b>{settings?.organiser_share ?? 20}%</b></div>
            <div><span>Checker</span><b>{settings?.checker_share ?? 20}%</b></div>
            <div className="own"><span>Admin</span><b>{settings?.admin_share ?? 20}%</b></div>
          </div>
          <div className="breakdown-note">
            <TrendingUp size={13} /> Applied to the actual collected pool of every completed match.
          </div>
          <Link to="/admin/settings" className="btn btn-outline btn-sm btn-block"><HandCoins size={15} /> Edit split & UPI</Link>
        </section>
      </div>
    </div>
  )
}
