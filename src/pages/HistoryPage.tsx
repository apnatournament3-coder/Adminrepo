import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, History as HistoryIcon, Lock, Wallet } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { getMyTransactions } from '../lib/api'
import { useAsync } from '../hooks/useAsync'
import { Empty, PageHead, Spinner, StatCard, Tabs } from '../components/ui'
import { TxnRow } from '../components/TxnRow'
import { formatDate, formatINR } from '../lib/utils'

type Filter = 'all' | 'in' | 'out' | 'locked'

export function HistoryPage() {
  const { profile, settings } = useAuth()
  const holdHours = settings?.prize_hold_hours ?? 24
  const [filter, setFilter] = useState<Filter>('all')
  const { data, loading, error } = useAsync(async () => {
    if (!profile) return []
    return getMyTransactions(profile.id, 200)
  }, [profile?.id])

  const rows = data ?? []
  const filtered = useMemo(
    () =>
      rows.filter((t) => {
        if (filter === 'in') return t.amount > 0
        if (filter === 'out') return t.amount < 0
        if (filter === 'locked') return t.status === 'locked'
        return true
      }),
    [rows, filter],
  )

  const inbound = rows.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0)
  const outbound = rows.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0)
  const locked = rows.filter((t) => t.status === 'locked').reduce((s, t) => s + t.amount, 0)

  const groups = useMemo(() => {
    const map = new Map<string, typeof filtered>()
    for (const txn of filtered) {
      const key = formatDate(txn.created_at)
      const list = map.get(key) ?? []
      list.push(txn)
      map.set(key, list)
    }
    return [...map.entries()]
  }, [filtered])

  return (
    <div className="stack">
      <PageHead title="Wallet history" sub="Every credit and debit, newest first." />

      <div className="stat-grid stat-grid-3">
        <StatCard label="Money in" value={formatINR(inbound)} icon={ArrowDownLeft} tone="green" />
        <StatCard label="Money out" value={formatINR(outbound)} icon={ArrowUpRight} tone="red" />
        <StatCard label="Locked prizes" value={formatINR(locked)} icon={Lock} tone="gold" />
      </div>

      <Tabs<Filter>
        value={filter}
        onChange={setFilter}
        items={[
          { id: 'all', label: 'All', count: rows.length },
          { id: 'in', label: 'Money in' },
          { id: 'out', label: 'Money out' },
          { id: 'locked', label: 'Locked' },
        ]}
      />

      {loading ? (
        <Spinner label="Loading your ledger" />
      ) : error ? (
        <Empty icon={Wallet} title="Could not load history" text={error} />
      ) : filtered.length === 0 ? (
        <Empty icon={HistoryIcon} title="No transactions" text="Deposits, entries, prizes and withdrawals will appear here." />
      ) : (
        <div className="history-groups">
          {groups.map(([date, txns]) => (
            <section className="history-group" key={date}>
              <h3>{date}</h3>
              <div className="card txn-list">
                {txns.map((t) => <TxnRow key={t.id} txn={t} />)}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="content-hint">
        <Lock size={14} /> {holdHours === 0 ? 'No prize hold is active. Locked rows appear only for temporary admin holds.' : `Locked amounts are winner prizes inside the ${holdHours}-hour safety hold. They unlock automatically.`}
      </div>
    </div>
  )
}
