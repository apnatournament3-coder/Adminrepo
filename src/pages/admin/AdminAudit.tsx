import { useMemo, useState } from 'react'
import {
  CircleDollarSign,
  Coins,
  ScrollText,
  Search,
  ShieldCheck,
  UserCog,
} from 'lucide-react'
import { adminGetAudit } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import {
  Alert,
  Badge,
  Empty,
  Input,
  PageHead,
  Select,
  Spinner,
  StatCard,
  Tabs,
} from '../../components/ui'
import { formatDateTime, formatINR, timeAgo } from '../../lib/utils'

type Filter = 'all' | 'money' | 'roles' | 'security' | 'tournaments' | 'misdeeds' | 'checker'

const moneyActions = /balance|deposit|withdrawal|payout|settle|refund|payment|entry/i
const roleActions = /role|ban|wanted|complaint/i
const securityActions = /admin|login|unlock|password|settings|maintenance/i
const misdeedsActions = /strike|points_adjusted|player_banned_fair_report|report_and_ban/i
const checkerActions = /tournament_approved|tournament_rejected|tournament_settled|result_submitted/i

function moneyInDetails(details: Record<string, unknown> | null) {
  if (!details) return null
  const raw = details.amount ?? details.pool ?? details.balance
  if (raw === undefined || raw === null || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

export function AdminAudit() {
  const [tab, setTab] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [action, setAction] = useState('all')

  const { data, loading, error } = useAsync(() => adminGetAudit(400), [])

  const actions = useMemo(
    () => [...new Set((data ?? []).map((a) => a.action))].sort(),
    [data],
  )

  const filtered = useMemo(() => {
    return (data ?? []).filter((a) => {
      const haystack = `${a.action} ${a.actor_username} ${a.target_type} ${a.target_id} ${JSON.stringify(a.details ?? {})}`.toLowerCase()
      if (search && !haystack.includes(search.toLowerCase())) return false
      if (action !== 'all' && a.action !== action) return false
      switch (tab) {
        case 'money':
          return moneyActions.test(a.action)
        case 'roles':
          return roleActions.test(a.action)
        case 'security':
          return securityActions.test(a.action)
        case 'tournaments':
          return /tournament|result|game/i.test(a.action)
        case 'misdeeds':
          return misdeedsActions.test(a.action) || /strike|cancelled/i.test(a.action)
        case 'checker':
          return checkerActions.test(a.action)
        default:
          return true
      }
    })
  }, [data, tab, search, action])

  const summary = useMemo(() => {
    const rows = data ?? []
    const moved = rows
      .filter((a) => moneyActions.test(a.action))
      .reduce((sum, a) => sum + Math.abs(moneyInDetails(a.details) ?? 0), 0)
    return {
      total: rows.length,
      moved,
      roleChanges: rows.filter((a) => roleActions.test(a.action)).length,
      security: rows.filter((a) => securityActions.test(a.action)).length,
    }
  }, [data])

  return (
    <div className="stack">
      <PageHead
        title="Money audit"
        sub="Every wallet movement, role change, ban, result decision and settings edit with actor and timestamp."
        right={<Badge tone="info"><ScrollText size={12} /> {summary.total} entries</Badge>}
      />

      {error && <Alert tone="danger" title="Could not load the audit trail">{error}</Alert>}
      <Alert tone="info" title="Independent audit">
        Use this log to catch checker–organiser collusion, fake screenshots, duplicate UTRs and unexplained balance changes.
        Wallet transactions also show the resulting balance for each unique username.
      </Alert>

      <div className="stat-grid">
        <StatCard label="Money-related entries" value={summary.moved ? formatINR(summary.moved) : '—'} icon={Coins} tone="green" sub="Sum of logged amounts / pools" />
        <StatCard label="Total audit entries" value={summary.total} icon={ScrollText} tone="brand" sub="Latest 400 loaded" />
        <StatCard label="Role & safety actions" value={summary.roleChanges} icon={UserCog} tone="gold" sub="Roles, bans, wanted, complaints" />
        <StatCard label="Security actions" value={summary.security} icon={ShieldCheck} tone="blue" sub="Admin, settings, maintenance" />
      </div>

      <Tabs<Filter>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'all', label: 'All' },
          { id: 'money', label: 'Money' },
          { id: 'roles', label: 'Roles & safety' },
          { id: 'tournaments', label: 'Tournaments' },
          { id: 'misdeeds', label: 'Misdeeds' },
          { id: 'checker', label: 'Checker audits' },
          { id: 'security', label: 'Security' },
        ]}
      />

      <div className="filter-row">
        <div className="search-wrap compact">
          <Search size={16} />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actor, target or details" />
        </div>
        <Select value={action} onChange={(e) => setAction(e.target.value)} className="filter-select">
          <option value="all">All actions</option>
          {actions.map((a) => <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>)}
        </Select>
      </div>

      {loading ? (
        <Spinner label="Reading audit trail" />
      ) : filtered.length === 0 ? (
        <Empty icon={ScrollText} title="No entries match" text="Try a different filter or clear the search." />
      ) : (
        <div className="card audit-table">
          <div className="audit-table-head">
            <span>Action</span>
            <span>Actor</span>
            <span>Target</span>
            <span>Details</span>
            <span>When</span>
          </div>
          {filtered.map((a) => {
            const amount = moneyInDetails(a.details)
            return (
              <div className="audit-table-row" key={a.id}>
                <span className="audit-action">
                  <i className={moneyActions.test(a.action) ? 'money' : roleActions.test(a.action) ? 'role' : 'other'} />
                  {a.action.replace(/_/g, ' ')}
                </span>
                <span>@{a.actor_username ?? 'system'}</span>
                <span className="muted-note">{a.target_type ? `${a.target_type} ${a.target_id?.slice(0, 8) ?? ''}` : '—'}</span>
                <span className="audit-detail">
                  {amount !== null && <b><CircleDollarSign size={12} /> {formatINR(amount)}</b>}
                  {a.details && <code>{JSON.stringify(a.details)}</code>}
                </span>
                <span className="audit-time" title={formatDateTime(a.created_at)}>{timeAgo(a.created_at)}</span>
              </div>
            )
          })}
        </div>
      )}

      <div className="content-hint">
        <ShieldCheck size={14} /> Audit entries are append-only. Admin actions cannot be deleted from the app.
      </div>
    </div>
  )
}
