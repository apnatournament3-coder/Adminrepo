import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CircleAlert,
  Filter,
  MessageSquare,
  Send,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { adminGetComplaints, adminResolveComplaint, mediaUrl } from '../../lib/api'
import { useAsync } from '../../hooks/useAsync'
import {
  Alert,
  Badge,
  Button,
  Empty,
  Field,
  Modal,
  PageHead,
  Select,
  Spinner,
  Tabs,
  Textarea,
} from '../../components/ui'
import { errorMessage, formatDateTime, timeAgo } from '../../lib/utils'
import type { Complaint, ComplaintStatus } from '../../lib/types'

type Tab = 'open' | 'in_review' | 'resolved' | 'dismissed' | 'all'

const categories: Record<string, string> = {
  payment: 'Deposit / withdrawal',
  tournament: 'Tournament',
  organiser: 'Organiser',
  checker: 'Checker decision',
  cheating: 'Cheating / fake proof',
  account: 'Account',
  other: 'Other',
}

const statusTone: Record<ComplaintStatus, 'warn' | 'info' | 'success' | 'muted'> = {
  open: 'warn',
  in_review: 'info',
  resolved: 'success',
  dismissed: 'muted',
}

export function AdminComplaints() {
  const { profile } = useAuth()
  const { toast, success } = useToast()
  const [tab, setTab] = useState<Tab>('open')
  const [selected, setSelected] = useState<Complaint | null>(null)
  const [status, setStatus] = useState<'in_review' | 'resolved' | 'dismissed'>('in_review')
  const [reply, setReply] = useState('')
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const { data, loading, error, reload } = useAsync(
    () => adminGetComplaints(tab === 'all' ? undefined : tab),
    [tab],
  )

  const counts = useMemo(() => {
    const list = data ?? []
    return {
      total: list.length,
      open: list.filter((c) => c.status === 'open').length,
    }
  }, [data])

  const openComplaint = (c: Complaint) => {
    setSelected(c)
    setStatus(c.status === 'open' ? 'in_review' : (c.status as 'in_review' | 'resolved' | 'dismissed'))
    setReply(c.admin_reply ?? '')
    setAttachmentUrl(null)
    if (c.attachment_url) {
      mediaUrl(c.attachment_url, 'receipts').then(setAttachmentUrl).catch(() => setAttachmentUrl(null))
    }
  }

  const resolve = async () => {
    if (!selected || !profile) return
    if (reply.trim().length < 3) return toast('Write a reply before saving.', 'error')
    setBusy(true)
    try {
      await adminResolveComplaint(selected.id, status, reply.trim())
      success('Complaint updated and the user was notified.')
      setSelected(null)
      await reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <PageHead
        title="Complaints"
        sub="Reply to players, investigate cheating and keep an audit trail of decisions."
        right={<Badge tone="warn"><CircleAlert size={12} /> {counts.open} open</Badge>}
      />

      {error && <Alert tone="danger" title="Could not load complaints">{error}</Alert>}

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'open', label: 'Open' },
          { id: 'in_review', label: 'In review' },
          { id: 'resolved', label: 'Resolved' },
          { id: 'dismissed', label: 'Dismissed' },
          { id: 'all', label: 'All' },
        ]}
      />

      {loading ? (
        <Spinner label="Loading complaints" />
      ) : !data || data.length === 0 ? (
        <Empty icon={MessageSquare} title="No complaints here" text="Player reports and appeals appear in this queue." />
      ) : (
        <div className="complaint-admin-list">
          {data.map((c) => (
            <button key={c.id} className="complaint-admin-row" onClick={() => openComplaint(c)}>
              <span className={`quick-icon ${c.status === 'open' ? 'orange' : c.status === 'resolved' ? 'green' : 'blue'}`}>
                <MessageSquare size={18} />
              </span>
              <div className="complaint-admin-main">
                <div>
                  <b>{c.subject}</b>
                  <Badge tone={statusTone[c.status]}>{c.status.replace('_', ' ')}</Badge>
                </div>
                <small>
                  @{c.from_username ?? 'user'} · {categories[c.category] ?? c.category}
                  {c.against_username ? ` · against @${c.against_username}` : ''} · {timeAgo(c.created_at)}
                </small>
                <p>{c.message}</p>
              </div>
              {c.admin_reply && <Badge tone="success"><ShieldCheck size={11} /> Replied</Badge>}
            </button>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.subject ?? 'Complaint'}
        sub={selected ? `From @${selected.from_username ?? 'user'} · ${formatDateTime(selected.created_at)}` : ''}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelected(null)}>Close</Button>
            <Button icon={Send} loading={busy} onClick={resolve}>Save & notify user</Button>
          </>
        }
      >
        {selected && (
          <div className="complaint-detail">
            <div className="complaint-facts">
              <div><span>Category</span><b>{categories[selected.category] ?? selected.category}</b></div>
              <div><span>Against</span><b>{selected.against_username ? `@${selected.against_username}` : 'General'}</b></div>
              <div><span>Status</span><Badge tone={statusTone[selected.status]}>{selected.status.replace('_', ' ')}</Badge></div>
            </div>

            <div className="complaint-message">
              <b>Player message</b>
              <p>{selected.message}</p>
            </div>

            {attachmentUrl && (
              <a href={attachmentUrl} target="_blank" rel="noreferrer" className="attachment-link">
                <ShieldCheck size={15} /> Open attached screenshot
              </a>
            )}

            <div className="form">
              <Field label="Update status">
                <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                  <option value="in_review">In review</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </Select>
              </Field>
              <Field label="Admin reply" hint="Shown to the player in Support → My complaints">
                <Textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={4} placeholder="Explain the decision and next steps" maxLength={2000} />
              </Field>
            </div>

            {selected.against_username && (
              <Alert tone="info" title="Need to act on the other account?">
                Search <b>@{selected.against_username}</b> in users to add a restriction, role change or wanted-list flag.
              </Alert>
            )}

            <div className="audit-mini">
              <span>Complaint #{selected.id.slice(0, 8)}</span>
              <span>Updated {formatDateTime(selected.updated_at)}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
