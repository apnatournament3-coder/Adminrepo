import { useEffect, useState } from 'react'
import {
  ArrowUpFromLine,
  BanknoteArrowDown,
  Check,
  Eye,
  QrCode,
  Search,
  Smartphone,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminGetWithdrawals, adminReviewWithdrawal, mediaUrl } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import {
  Alert,
  Badge,
  Button,
  CopyButton,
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
import type { Withdrawal } from '../../lib/types'

type Tab = 'pending' | 'paid' | 'rejected' | 'all'

export function AdminWithdrawals() {
  const { profile } = useAuth()
  const { toast, success } = useToast()
  const [tab, setTab] = useState<Tab>('pending')
  const [selected, setSelected] = useState<Withdrawal | null>(null)
  const [qrUrl, setQrUrl] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<'paid' | 'reject' | null>(null)
  const [search, setSearch] = useState('')

  const { data, loading, error, reload } = useAsync(
    () => adminGetWithdrawals(tab === 'all' ? undefined : tab),
    [tab],
  )

  useEffect(() => {
    setQrUrl(null)
    setNote('')
    if (!selected?.qr_url) return
    mediaUrl(selected.qr_url, 'receipts').then(setQrUrl).catch(() => setQrUrl(null))
  }, [selected?.id])

  const rows = (data ?? []).filter((w) =>
    search
      ? `${w.username ?? ''} ${w.upi_id} ${w.amount} ${w.phone}`.toLowerCase().includes(search.toLowerCase())
      : true,
  )
  const pendingTotal = (data ?? []).filter((w) => w.status === 'pending').reduce((s, w) => s + w.amount, 0)

  const review = async (action: 'paid' | 'reject') => {
    if (!selected || !profile) return
    if (action === 'reject' && note.trim().length < 3) return toast('Add a rejection reason.', 'error')
    setBusy(action)
    try {
      await adminReviewWithdrawal(selected.id, action, note.trim() || 'Paid to the provided UPI ID.')
      success(
        action === 'paid'
          ? `Marked paid. Balance was already reserved for @${selected.username}.`
          : `Withdrawal rejected and amount returned to @${selected.username}.`,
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
        title="Withdrawals"
        sub="Pay manually to the verified UPI ID, then mark the request paid. Rejecting refunds the reserved amount."
        right={<Badge tone="warn"><BanknoteArrowDown size={12} /> Pending {formatINR(pendingTotal)}</Badge>}
      />

      {error && <Alert tone="danger" title="Could not load withdrawals">{error}</Alert>}
      <Alert tone="info" title="Manual UPI payout">
        Match the UPI ID, QR and mobile number before paying. The amount is already deducted from the user&apos;s available
        balance when the request is created. Mark paid only after the transfer succeeds.
      </Alert>

      <div className="filter-row">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { id: 'pending', label: 'Pending' },
            { id: 'paid', label: 'Paid' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All' },
          ]}
        />
        <div className="search-wrap compact">
          <Search size={16} />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user or UPI ID" />
        </div>
      </div>

      {loading ? (
        <Spinner label="Loading withdrawal requests" />
      ) : rows.length === 0 ? (
        <Empty icon={ArrowUpFromLine} title="No withdrawals here" text="Payout requests appear here with the user's UPI and QR." />
      ) : (
        <div className="payment-list">
          {rows.map((w) => (
            <div className="payment-card" key={w.id}>
              <span className="payment-icon orange"><ArrowUpFromLine size={19} /></span>
              <div className="payment-main">
                <div className="payment-top">
                  <b>{formatINR(w.amount)}</b>
                  <PaymentStatus status={w.status} />
                </div>
                <span>@{w.username ?? w.user_id.slice(0, 8)}</span>
                <small>{w.upi_id} · {w.phone} · {formatDateTime(w.created_at)}</small>
                {w.admin_note && <em>Admin: {w.admin_note}</em>}
              </div>
              <Button size="sm" variant="outline" icon={Eye} onClick={() => setSelected(w)}>
                {w.status === 'pending' ? 'Review' : 'Details'}
              </Button>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Withdrawal review"
        sub={selected ? `@${selected.username} · ${formatINR(selected.amount)}` : ''}
        size="lg"
        footer={
          selected?.status === 'pending' ? (
            <>
              <Button variant="ghost" onClick={() => setSelected(null)}>Close</Button>
              <Button variant="danger" icon={X} loading={busy === 'reject'} onClick={() => review('reject')}>Reject & refund</Button>
              <Button icon={Check} loading={busy === 'paid'} onClick={() => review('paid')}>Mark as paid</Button>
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
              <div><span>UPI ID</span><b>{selected.upi_id}</b></div>
              <div><span>Mobile</span><b>{selected.phone}</b></div>
              <div><span>Status</span><PaymentStatus status={selected.status} /></div>
              <div><span>Requested</span><b>{formatDateTime(selected.created_at)}</b></div>
            </div>

            <div className="withdraw-pay">
              <div className="upi-pay-card">
                <span className="eyebrow"><Smartphone size={13} /> Pay to this UPI</span>
                <div className="upi-big">{selected.upi_id}</div>
                <CopyButton value={selected.upi_id} label="Copy UPI ID" />
                <div className="upi-meta">
                  <span>Amount <b>{formatINR(selected.amount)}</b></span>
                  <span>Phone <b>{selected.phone}</b></span>
                </div>
              </div>
              <div className="qr-pay">
                {qrUrl ? (
                  <a href={qrUrl} target="_blank" rel="noreferrer" className="qr-pay-img">
                    <img src={qrUrl} alt="User UPI QR" />
                    <span><QrCode size={14} /> Open QR</span>
                  </a>
                ) : (
                  <div className="qr-pay-img placeholder"><QrCode size={24} /><span>No QR uploaded</span></div>
                )}
              </div>
            </div>

            {selected.status === 'pending' && (
              <Field label="Admin note (required for rejection)">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Payment reference or rejection reason" maxLength={500} />
              </Field>
            )}

            <Alert tone="warn" title="Irreversible">
              UPI transfers cannot be reversed. Double-check the payee name shown in your UPI app before confirming.
            </Alert>
          </div>
        )}
      </Modal>
    </div>
  )
}
