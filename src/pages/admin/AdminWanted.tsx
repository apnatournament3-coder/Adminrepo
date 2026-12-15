import { useState } from 'react'
import {
  Ban,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Trash2,
  UserSearch,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminAddWanted, adminGetWanted, adminRemoveWanted, adminSearchUsers } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Empty,
  Field,
  Input,
  PageHead,
  Spinner,
  StatCard,
} from '../../components/ui'
import { errorMessage, formatDateTime, isBanned } from '../../lib/utils'

export function AdminWanted() {
  const { profile } = useAuth()
  const { toast, success } = useToast()
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const { data, loading, error, reload } = useAsync(() => adminGetWanted(), [])
  const results = useAsync(
    async () => (term.trim().length >= 2 ? adminSearchUsers(term.trim()) : []),
    [term],
  )

  const add = async (userId: string, username: string) => {
    if (reason.trim().length < 3) return toast('Add a reason before flagging an account.', 'error')
    setBusy(userId)
    try {
      await adminAddWanted(userId, reason.trim())
      success(`@${username} added to the wanted list.`)
      setReason('')
      await reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const remove = async (userId: string, username?: string) => {
    setBusy(userId)
    try {
      await adminRemoveWanted(userId)
      success(`@${username ?? 'user'} removed from the wanted list.`)
      await reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="stack">
      <PageHead
        title="Wanted list"
        sub="Accounts flagged for fake UTRs, proof fraud, collusion or abuse."
        right={<Badge tone="danger"><ShieldAlert size={12} /> {data?.length ?? 0} flagged</Badge>}
      />

      {error && <Alert tone="danger" title="Could not load the wanted list">{error}</Alert>}
      <Alert tone="warn" title="Use this with a restriction">
        The wanted list is an admin watchlist. Pair it with a 24-hour, 7-day or permanent ban when the account is actively
        abusing payments or proof. Every add and removal is audited.
      </Alert>

      <div className="stat-grid stat-grid-3">
        <StatCard label="Flagged accounts" value={data?.length ?? 0} icon={ShieldX} tone="red" sub="Payment + proof abuse" />
        <StatCard label="Fake UTR flags" value={(data ?? []).filter((w) => /utr|payment|deposit/i.test(w.reason)).length} icon={Ban} tone="gold" sub="Payment fraud" />
        <StatCard label="Proof fraud flags" value={(data ?? []).filter((w) => /proof|fake|collusion|record/i.test(w.reason)).length} icon={ShieldAlert} tone="brand" sub="Match integrity" />
      </div>

      <div className="wanted-layout">
        <section className="card">
          <div className="card-head"><h2><ShieldX size={17} /> Flagged accounts</h2><span className="muted-note">Newest first</span></div>
          {loading ? (
            <Spinner label="Loading wanted list" />
          ) : !data || data.length === 0 ? (
            <Empty icon={ShieldCheck} title="Wanted list is empty" text="Flag an account from the search panel or from Users & roles." />
          ) : (
            <div className="wanted-list">
              {data.map((w) => (
                <div className="wanted-row" key={w.user_id}>
                  <Avatar name={w.username} size={38} />
                  <div className="wanted-main">
                    <b>@{w.username ?? w.user_id.slice(0, 8)}</b>
                    <p>{w.reason}</p>
                    <small>Flagged {formatDateTime(w.created_at)}</small>
                  </div>
                  {w.is_banned ? <Badge tone="danger">Banned</Badge> : <Badge tone="muted">Watching</Badge>}
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    loading={busy === w.user_id}
                    onClick={() => remove(w.user_id, w.username)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="wanted-side">
          <section className="card">
            <div className="card-head"><h2><UserSearch size={17} /> Flag an account</h2></div>
            <div className="form">
              <Field label="Search user" hint="Username, phone, email or name">
                <form
                  className="search-wrap"
                  onSubmit={(e) => {
                    e.preventDefault()
                    setTerm(search.trim())
                  }}
                >
                  <Search size={16} />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search accounts" />
                  <button type="submit" className="btn btn-outline btn-sm">Find</button>
                </form>
              </Field>
              <Field label="Reason" hint="Required before adding">
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. repeated fake UTR" maxLength={200} />
              </Field>
            </div>

            {results.loading && <Spinner label="Searching" />}
            <div className="wanted-results">
              {(results.data ?? []).map((row) => (
                <div className="wanted-result" key={row.profile.id}>
                  <Avatar name={row.profile.username} url={row.profile.avatar_url} size={32} />
                  <div>
                    <b>@{row.profile.username}</b>
                    <small>{row.profile.phone} · {isBanned(row.profile.banned_until, row.profile.is_banned) ? 'restricted' : 'active'}</small>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={ShieldAlert}
                    loading={busy === row.profile.id}
                    onClick={() => add(row.profile.id, row.profile.username)}
                  >
                    Flag
                  </Button>
                </div>
              ))}
              {term.trim().length >= 2 && !results.loading && (results.data ?? []).length === 0 && (
                <p className="small-copy">No accounts found for “{term}”.</p>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2><Ban size={17} /> Suggested actions</h2></div>
            <ul className="side-list">
              <li><span>First fake UTR</span><b>Reject + flag</b></li>
              <li><span>Repeat fake UTR</span><b>7-day ban</b></li>
              <li><span>Fake proof</span><b>30-day ban</b></li>
              <li><span>Collusion</span><b>Permanent</b></li>
            </ul>
            <p className="small-copy">Remove the flag when an account is cleared after appeal. Keep the audit log intact.</p>
          </section>
        </aside>
      </div>
    </div>
  )
}
