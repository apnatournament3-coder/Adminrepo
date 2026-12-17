import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronDown,
  FileImage,
  HelpCircle,
  LifeBuoy,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
  Ticket,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { fileComplaint, getMyComplaints, uploadPrivate } from '../lib/api'
import { useAsync } from '../hooks/useAsync'
import { Alert, Badge, Button, Empty, Field, Input, PageHead, Select, Spinner, Textarea } from '../components/ui'
import { compressImage } from '../lib/auth'
import { errorMessage, formatDateTime } from '../lib/utils'
import type { ComplaintStatus } from '../lib/types'

const categories = [
  { value: 'payment', label: 'Deposit / withdrawal issue' },
  { value: 'tournament', label: 'Tournament or room issue' },
  { value: 'organiser', label: 'Organiser behaviour' },
  { value: 'checker', label: 'Checker decision' },
  { value: 'cheating', label: 'Cheating / fake proof' },
  { value: 'account', label: 'Account & login' },
  { value: 'other', label: 'Something else' },
]

function buildFaqs(holdHours: number) {
  return [
    {
      q: 'How do I add money?',
      a: 'Open Wallet → Add money, pay the exact amount to the admin UPI, then submit the UTR and screenshot. Admin verifies it manually before your balance is credited.',
    },
    {
      q: 'When do I get the room ID?',
      a: 'Room ID and password unlock automatically shortly before the start time (as set by the platform — different timings may apply to organiser and user-created matches). You must have joined the tournament to see them.',
    },
    {
      q: 'My match was cancelled. Where is my refund?',
      a: 'Cancelled matches are refunded automatically to your wallet. If a result is not submitted/approved within the result deadline set by the platform, the match may be cancelled and refunds issued as per rules.',
    },
    {
      q: 'Why is my prize locked?',
      a: holdHours > 0
        ? `Winner prizes stay locked for ${holdHours} hour${holdHours === 1 ? '' : 's'} so admins and checkers can audit proof. The amount unlocks automatically after that.`
        : 'Winner prizes are credited immediately. Admins can still audit proof and reverse fraudulent payouts.',
    },
    {
      q: 'I forgot my password.',
      a: 'Use the Forgot password page. You need the exact username, registered mobile and email. All three must match the account.',
    },
  ]
}

const statusTone: Record<ComplaintStatus, 'warn' | 'info' | 'success' | 'muted'> = {
  open: 'warn',
  in_review: 'info',
  resolved: 'success',
  dismissed: 'muted',
}

export function SupportPage() {
  const { profile, settings } = useAuth()
  const faqs = buildFaqs(settings?.prize_hold_hours ?? 24)
  const { toast, success } = useToast()
  const [category, setCategory] = useState('payment')
  const [against, setAgainst] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  const { data, loading, reload } = useAsync(async () => (profile ? getMyComplaints(profile.id) : []), [profile?.id])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (subject.trim().length < 4) return setError('Add a short subject.')
    if (message.trim().length < 15) return setError('Describe the issue in at least 15 characters.')
    setBusy(true)
    try {
      let path: string | null = null
      if (file && profile) {
        const compressed = await compressImage(file)
        path = await uploadPrivate('receipts', compressed, profile.id, 'complaint-')
      }
      await fileComplaint({
        againstUsername: against.trim().replace(/^@/, '') || null,
        category,
        subject: subject.trim(),
        message: message.trim(),
        attachmentPath: path,
      })
      success('Complaint submitted. Admin will reply in the app.')
      setAgainst('')
      setSubject('')
      setMessage('')
      setFile(null)
      await reload()
    } catch (err) {
      setError(errorMessage(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <PageHead title="Support & complaints" sub="Report a problem, appeal a decision or ask for help." />

      <div className="support-grid">
        <div className="support-main">
          <section className="card">
            <div className="card-head">
              <h2><MessageSquare size={17} /> Raise a complaint</h2>
              <Badge tone="info"><ShieldCheck size={11} /> Reviewed by admin</Badge>
            </div>
            {error && <Alert tone="danger">{error}</Alert>}
            <form onSubmit={submit} className="form">
              <div className="form-two">
                <Field label="Category">
                  <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </Select>
                </Field>
                <Field label="Against username (optional)" hint="Leave blank for general issues">
                  <Input
                    value={against}
                    onChange={(e) => setAgainst(e.target.value.replace(/[^A-Za-z0-9_@]/g, ''))}
                    placeholder="@username"
                    autoCapitalize="none"
                  />
                </Field>
              </div>
              <Field label="Subject">
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Short summary" maxLength={120} />
              </Field>
              <Field label="What happened?" hint="Include tournament name, UTR or timestamps if relevant">
                <Textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  placeholder="Explain the issue with as much detail as possible…"
                  maxLength={4000}
                />
              </Field>
              <Field label="Screenshot (optional)">
                <label className="file-drop">
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  <FileImage size={19} />
                  <span>{file ? file.name : 'Attach a screenshot'}</span>
                </label>
              </Field>
              <Button type="submit" loading={busy} icon={Send}>Submit complaint</Button>
            </form>
          </section>

          <section className="card">
            <div className="card-head">
              <h2><Ticket size={17} /> My complaints</h2>
              <button type="button" className="text-link" onClick={() => void reload()}>Refresh</button>
            </div>
            {loading ? (
              <Spinner label="Loading your complaints" />
            ) : !data || data.length === 0 ? (
              <Empty icon={LifeBuoy} title="No complaints filed" text="Your tickets and admin replies will appear here." />
            ) : (
              <div className="complaint-list">
                {data.map((c) => (
                  <div className="complaint-item" key={c.id}>
                    <div className="complaint-top">
                      <span className="complaint-cat">{categories.find((x) => x.value === c.category)?.label ?? c.category}</span>
                      <Badge tone={statusTone[c.status]}>{c.status.replace('_', ' ')}</Badge>
                    </div>
                    <b>{c.subject}</b>
                    <p>{c.message}</p>
                    <small>
                      {formatDateTime(c.created_at)}
                      {c.against_username ? ` · against @${c.against_username}` : ''}
                    </small>
                    {c.admin_reply && (
                      <div className="admin-reply">
                        <ShieldCheck size={14} />
                        <div><b>Admin reply</b><span>{c.admin_reply}</span></div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="support-side">
          <section className="card">
            <div className="card-head"><h2><HelpCircle size={17} /> Quick answers</h2></div>
            <div className="faq-list">
              {faqs.map((f, i) => (
                <div className={`faq-item ${openFaq === i ? 'open' : ''}`} key={f.q}>
                  <button type="button" onClick={() => setOpenFaq(openFaq === i ? null : i)}>
                    <span>{f.q}</span>
                    <ChevronDown size={16} />
                  </button>
                  {openFaq === i && <p>{f.a}</p>}
                </div>
              ))}
            </div>
          </section>

          <section className="card support-contact">
            <span className="quick-icon purple"><Mail size={19} /></span>
            <div>
              <b>Email support</b>
              <small>{settings?.support_email || 'apnatournament3@gmail.com'}</small>
            </div>
            <a className="btn btn-outline btn-sm" href={`mailto:${settings?.support_email || 'apnatournament3@gmail.com'}`}>Mail</a>
          </section>

          <section className="card">
            <div className="card-head"><h2>Fair-play reminders</h2></div>
            <ul className="side-list">
              <li><span>Room sharing</span><b>Ban</b></li>
              <li><span>Fake UTR</span><b>Wanted list</b></li>
              <li><span>Fake proof</span><b>Strike + ban</b></li>
              <li><span>Abusive chat</span><b>Suspension</b></li>
            </ul>
            <p className="small-copy">Admin decisions are made from the uploaded proof and the wallet audit trail. Keep screenshots and recordings safe.</p>
          </section>
        </aside>
      </div>

      <div className="content-hint">
        <ShieldCheck size={14} /> Never share your password, UPI PIN or OTP with anyone, including someone claiming to be admin.
      </div>
    </div>
  )
}
