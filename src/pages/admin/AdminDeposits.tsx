import { useEffect, useState } from 'react'
import {
  ArrowDownToLine,
  Check,
  Eye,
  FileImage,
  ReceiptText,
  Search,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminGetDeposits, adminReviewDeposit, mediaUrl } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import {
  Alert,
  Badge,
  Button,
  Empty,
  Field,
  Input,
  Modal,
  PageHead,
  Spinner,
  Tabs,
  Textarea,
} from '../../components/ui'
import { PaymentStatus } from '../../components/TxnRow'
import { errorMessage, formatDateTime, formatINR } from '../../lib/utils'
import type { Deposit } from '../../lib/types'

type Tab = 'pending' | 'approved' | 'rejected' | 'all'

export function AdminDeposits() {
  const { profile } = useAuth()
  const { toast, success } = useToast()
  const [tab, setTab] = useState<Tab>('pending')
  const [selected, setSelected] = useState<Deposit | null>(null)
  const [shotUrl, setShotUrl] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null)
  const [search, setSearch] = useState('')

  const { data, loading, error, reload } = useAsync(
    () => adminGetDeposits(tab === 'all' ? undefined : tab),
    [tab],
  )

  useEffect(() => {
    setShotUrl(null)
    setNote('')
    if (!selected?.screenshot_url) return
    mediaUrl(selected.screenshot_url, 'receipts').then(setShotUrl).catch(() => setShotUrl(null))
  }, [selected?.id])

  const rows = (data ?? []).filter((d) =>
    search
      ? `${d.username ?? ''} ${d.utr} ${d.amount}`.toLowerCase().includes(search.toLowerCase())
      : true,
  )
  const pendingTotal = (data ?? []).filter((d) => d.status === 'pending').reduce((s, d) => s + d.amount, 0)

  const review = async (approve: boolean) => {
    if (!selected || !profile) return
    if (!approve && note.trim().length < 3) return toast('Add a rejection reason.', 'error')
    setBusy(approve ? 'approve' : 'reject')
    try {
      await adminReviewDeposit(selected.id, approve, note.trim() || 'Payment verified by admin.')
      success(
        approve
          ? `${formatINR(selected.amount)} credited to @${selected.username}.`
          : `Deposit rejected for @${selected.username}.`,
      )
      setSelected(null)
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
        title="Deposits"
        sub="Verify UTR and screenshot before crediting a wallet. Fake UTRs should be rejected and flagged."
        right={<Badge tone="warn"><ReceiptText size={12} /> Pending {formatINR(pendingTotal)}</Badge>}
      />

      {error && <Alert tone="danger" title="Could not load deposits">{error}</Alert>}
      <Alert tone="info" title="Manual verification">
        Confirm the UTR appears in the admin UPI statement, the amount matches exactly and the screenshot is not edited.
        Approval credits the wallet instantly and writes an audit entry.
      </Alert>

      <div className="filter-row">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { id: 'pending', label: 'Pending' },
            { id: 'approved', label: 'Approved' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All' },
          ]}
        />
        <div className="search-wrap compact">
          <Search size={16} />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search username or UTR" />
        </div>
      </div>

      {loading ? (
        <Spinner label="Loading deposit requests" />
      ) : rows.length === 0 ? (
        <Empty icon={ArrowDownToLine} title="No deposits here" text="New UTR submissions appear in this queue instantly." />
      ) : (
        <div className="payment-list">
          {rows.map((d) => (
            <div className="payment-card" key={d.id}>
              <span className="payment-icon green"><ArrowDownToLine size={19} /></span>
              <div className="payment-main">
                <div className="payment-top">
                  <b>{formatINR(d.amount)}</b>
                  <PaymentStatus status={d.status} />
                </div>
                <span>@{d.username ?? d.user_id.slice(0, 8)}</span>
                <small>UTR <b>{d.utr}</b> · {formatDateTime(d.created_at)}</small>
                {d.admin_note && <em>Admin: {d.admin_note}</em>}
              </div>
              <Button size="sm" variant="outline" icon={Eye} onClick={() => setSelected(d)}>
                {d.status === 'pending' ? 'Review' : 'Details'}
              </Button>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Deposit review"
        sub={selected ? `@${selected.username} · ${formatINR(selected.amount)} · UTR ${selected.utr}` : ''}
        size="lg"
        footer={
          selected?.status === 'pending' ? (
            <>
              <Button variant="ghost" onClick={() => setSelected(null)}>Close</Button>
              <Button variant="danger" icon={X} loading={busy === 'reject'} onClick={() => review(false)}>Reject</Button>
              <Button icon={Check} loading={busy === 'approve'} onClick={() => review(true)}>Approve & credit</Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setSelected(null)}>Close</Button>
          )
        }
      >
        {selected && (
          <div className="payment-review">
            <div className="payment-facts">
              <div><span>User</span><b>@{selected.username ?? selected.user_id}</b></div>
              <div><span>Amount</span><b>{formatINR(selected.amount)}</b></div>
              <div><span>UTR</span><b>{selected.utr}</b></div>
              <div><span>Requested</span><b>{formatDateTime(selected.created_at)}</b></div>
              <div><span>Status</span><PaymentStatus status={selected.status} /></div>
              <div><span>Reviewed</span><b>{selected.reviewed_at ? formatDateTime(selected.reviewed_at) : '—'}</b></div>
            </div>

            <div className="proof-box">
              {shotUrl ? (
                <a href={shotUrl} target="_blank" rel="noreferrer" className="proof-preview">
                  <img src={shotUrl} alt="Payment screenshot" />
                  <span><FileImage size={14} /> Open screenshot</span>
                </a>
              ) : (
                <div className="proof-preview placeholder"><FileImage size={24} /><span>No screenshot attached</span></div>
              )}
              <div className="proof-info">
                <b>Verification checklist</b>
                <ul className="check-bullets">
                  <li>Amount matches exactly</li>
                  <li>UTR exists in the UPI statement</li>
                  <li>Receiver is the admin UPI</li>
                  <li>No duplicate UTR in the system</li>
                </ul>
                {selected.status === 'pending' && (
                  <Field label="Admin note (required for rejection)">
                    <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Reason or verification note" maxLength={500} />
                  </Field>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
