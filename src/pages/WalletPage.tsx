import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  BadgeIndianRupee,
  Banknote,
  Clock,
  Copy,
  FileImage,
  History,
  Info,
  Lock,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Wallet as WalletIcon,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  createDeposit,
  getMyDeposits,
  getMyTransactions,
  getMyWithdrawals,
  requestWithdrawal,
  uploadPrivate,
} from '../lib/api'
import { useAsync } from '../hooks/useAsync'
import { Alert, Badge, Button, CopyButton, Empty, Field, Input, PageHead, Spinner, Tabs } from '../components/ui'
import { PaymentStatus, TxnRow } from '../components/TxnRow'
import { compressImage } from '../lib/auth'
import { errorMessage, formatDateTime, formatINR, validateUtr } from '../lib/utils'
import QRCode from 'react-qr-code'

type Tab = 'deposit' | 'withdraw' | 'requests'

export function WalletPage() {
  const { profile, wallet, settings, refreshWallet } = useAuth()
  const holdHours = settings?.prize_hold_hours ?? 24
  const { toast, success } = useToast()
  const [params, setParams] = useSearchParams()
  const tab = (['deposit', 'withdraw', 'requests'].includes(params.get('tab') ?? '') ? params.get('tab') : 'deposit') as Tab

  const [amount, setAmount] = useState('')
  const [utr, setUtr] = useState('')
  const [screenshot, setScreenshot] = useState<File | null>(null)
  const [depositBusy, setDepositBusy] = useState(false)
  const [depositError, setDepositError] = useState('')

  const [wAmount, setWAmount] = useState('')
  const [upi, setUpi] = useState('')
  const [phone, setPhone] = useState('')
  const [qr, setQr] = useState<File | null>(null)
  const [withdrawBusy, setWithdrawBusy] = useState(false)
  const [withdrawError, setWithdrawError] = useState('')

  const { data, loading, error, reload } = useAsync(async () => {
    if (!profile) return { deposits: [], withdrawals: [], txns: [] }
    const [deposits, withdrawals, txns] = await Promise.all([
      getMyDeposits(profile.id),
      getMyWithdrawals(profile.id),
      getMyTransactions(profile.id, 12),
    ])
    return { deposits, withdrawals, txns }
  }, [profile?.id])

  const setTab = (next: Tab) => {
    setParams(next === 'deposit' ? {} : { tab: next })
  }

  const requests = useMemo(() => {
    if (!data) return []
    const list = [
      ...data.deposits.map((d) => ({
        kind: 'deposit' as const,
        id: d.id,
        amount: d.amount,
        status: d.status,
        created_at: d.created_at,
        note: d.admin_note,
        detail: `UTR ${d.utr}`,
      })),
      ...data.withdrawals.map((w) => ({
        kind: 'withdrawal' as const,
        id: w.id,
        amount: w.amount,
        status: w.status,
        created_at: w.created_at,
        note: w.admin_note,
        detail: w.upi_id,
      })),
    ]
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [data])

  const pending = requests.filter((r) => r.status === 'pending')
  const upiId = settings?.upi_id || 'apkatournament@upi'
  const upiName = settings?.upi_name || 'Apka Tournament'
  const qrValue = useMemo(() => {
    const amt = Number(amount)
    const base = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}&cu=INR`
    return amt > 0 ? `${base}&am=${amt.toFixed(2)}` : base
  }, [upiId, upiName, amount])

  const submitDeposit = async (e: React.FormEvent) => {
    e.preventDefault()
    setDepositError('')
    const amt = Number(amount)
    if (!settings) return setDepositError('Platform settings not loaded. Try again.')
    if (!amt || amt < settings.min_deposit) return setDepositError(`Minimum deposit is ${formatINR(settings.min_deposit)}.`)
    if (amt > 100000) return setDepositError('Maximum single deposit is ₹100,000.')
    if (!validateUtr(utr.trim())) return setDepositError('Enter the 8-22 character UTR from your payment app.')
    if (!screenshot) return setDepositError('Upload the payment screenshot.')
    if (!profile) return
    setDepositBusy(true)
    try {
      const file = await compressImage(screenshot)
      const path = await uploadPrivate('receipts', file, profile.id, 'deposit-')
      await createDeposit(amt, utr.trim(), path)
      success('Deposit request sent. Admin will verify your UTR.')
      setAmount('')
      setUtr('')
      setScreenshot(null)
      await refreshWallet()
      await reload()
      setTab('requests')
    } catch (err) {
      setDepositError(errorMessage(err))
    } finally {
      setDepositBusy(false)
    }
  }

  const submitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault()
    setWithdrawError('')
    const amt = Number(wAmount)
    if (!settings) return setWithdrawError('Platform settings not loaded. Try again.')
    if (!amt || amt < settings.min_withdrawal) return setWithdrawError(`Minimum withdrawal is ${formatINR(settings.min_withdrawal)}.`)
    if (amt > wallet.balance) return setWithdrawError('Amount is more than your available balance.')
    if (!/^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/.test(upi.trim())) return setWithdrawError('Enter a valid UPI ID (e.g. name@bank).')
    if (!/^[6-9]\d{9}$/.test(phone.trim())) return setWithdrawError('Enter a valid 10 digit mobile number.')
    if (!qr) return setWithdrawError('Upload your UPI QR code image.')
    if (!profile) return
    setWithdrawBusy(true)
    try {
      const file = await compressImage(qr)
      const path = await uploadPrivate('receipts', file, profile.id, 'qr-')
      await requestWithdrawal({ amount: amt, upiId: upi.trim(), phone: phone.trim(), qrPath: path })
      success('Withdrawal requested. Admin will pay to your UPI after review.')
      setWAmount('')
      setUpi('')
      setPhone('')
      setQr(null)
      await refreshWallet()
      await reload()
      setTab('requests')
    } catch (err) {
      setWithdrawError(errorMessage(err))
    } finally {
      setWithdrawBusy(false)
    }
  }

  return (
    <div className="stack">
      <PageHead
        title="Wallet"
        sub="Add money with UTR, request UPI payouts and track every movement."
        right={<Link to="/app/history" className="btn btn-outline btn-sm"><History size={15} /> Full history</Link>}
      />

      <section className="wallet-hero">
        <div className="wallet-hero-glow" />
        <div>
          <span className="wallet-label">Available balance</span>
          <b className="wallet-amount">{formatINR(wallet.balance)}</b>
          <div className="wallet-sub">
            <span><Lock size={13} /> Locked prizes {formatINR(wallet.locked)}</span>
            <span>Total {formatINR(wallet.balance + wallet.locked)}</span>
          </div>
        </div>
        <div className="wallet-actions">
          <Button size="sm" icon={Plus} onClick={() => setTab('deposit')}>Add money</Button>
          <Button size="sm" variant="outline" icon={ArrowUpFromLine} onClick={() => setTab('withdraw')}>Withdraw</Button>
        </div>
        <div className="wallet-meta">
          <span><ShieldCheck size={13} /> Server-side ledger</span>
          <span><Clock size={13} /> Manual review</span>
        </div>
      </section>

      {error && <Alert tone="danger" title="Could not load wallet">{error}</Alert>}
      {pending.length > 0 && (
        <Alert tone="info" title={`${pending.length} request${pending.length > 1 ? 's' : ''} pending`}>
          Admin is reviewing your UTR / payout. You will get a notification when it is processed.
        </Alert>
      )}

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'deposit', label: 'Add money' },
          { id: 'withdraw', label: 'Withdraw' },
          { id: 'requests', label: 'Requests', count: requests.length },
        ]}
      />

      <div className="wallet-grid">
        <div className="wallet-main">
          {tab === 'deposit' && (
            <section className="card">
              <div className="card-head">
                <h2>Add money</h2>
                <Badge tone="info"><ShieldCheck size={11} /> UTR verified</Badge>
              </div>
              <div className="deposit-steps">
                <span className="active">1. Pay</span>
                <span>2. Submit UTR</span>
                <span>3. Admin credits</span>
              </div>

              <div className="pay-box">
                <div className="qr-frame">
                  {settings?.upi_qr_url ? (
                    <img src={settings.upi_qr_url} alt="UPI QR" />
                  ) : (
                    <QRCode value={qrValue} size={150} bgColor="#ffffff" fgColor="#080b12" />
                  )}
                </div>
                <div className="pay-info">
                  <span className="eyebrow">Scan · Pay · Submit</span>
                  <h3>{upiName}</h3>
                  <div className="upi-line">
                    <span>{upiId}</span>
                    <CopyButton value={upiId} label="UPI ID" />
                  </div>
                  <p>Pay the exact amount to this UPI, then enter the UTR below with a screenshot. Never enter a fake UTR — it puts you on the wanted list.</p>
                  <div className="pay-chips">
                    {[50, 100, 200, 500].map((v) => (
                      <button key={v} type="button" className="chip" onClick={() => setAmount(String(v))}>₹{v}</button>
                    ))}
                  </div>
                </div>
              </div>

              {depositError && <Alert tone="danger">{depositError}</Alert>}
              <form onSubmit={submitDeposit} className="form">
                <div className="form-two">
                  <Field label="Amount (₹)" hint={`Min ${formatINR(settings?.min_deposit ?? 10)}`}>
                    <Input
                      type="number"
                      inputMode="decimal"
                      name="deposit_amount"
                      autoComplete="off"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="Enter amount"
                      min={1}
                      max={100000}
                    />
                  </Field>
                  <Field label="UTR / reference number" hint="From your UPI app history">
                    <Input
                      name="deposit_utr"
                      autoComplete="off"
                      value={utr}
                      onChange={(e) => setUtr(e.target.value.replace(/\s/g, ''))}
                      placeholder="12 digit UTR"
                      maxLength={22}
                    />
                  </Field>
                </div>
                <Field label="Payment screenshot" hint="JPG or PNG showing amount, UTR and receiver">
                  <label className="file-drop">
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)} />
                    <FileImage size={20} />
                    <span>{screenshot ? screenshot.name : 'Tap to upload screenshot'}</span>
                  </label>
                </Field>
                <Button type="submit" block loading={depositBusy} icon={ArrowDownToLine}>Submit deposit for verification</Button>
              </form>
              <div className="limit-note">
                <Info size={14} /> Max 5 deposit/withdrawal requests per 24 hours, with a 30-minute gap between requests. Winner prizes follow the platform prize-hold setting ({holdHours === 0 ? 'no hold' : `${holdHours}h`}).
              </div>
            </section>
          )}

          {tab === 'withdraw' && (
            <section className="card">
              <div className="card-head">
                <h2>Withdraw to UPI</h2>
                <Badge tone="warn"><Clock size={11} /> Manual payout</Badge>
              </div>
              {wallet.locked > 0 && (
                <Alert tone="info" title="Locked prize money">
                  {formatINR(wallet.locked)} is still locked ({holdHours === 0 ? 'temporary hold' : `${holdHours}-hour winner hold`}). It becomes available automatically.
                </Alert>
              )}
              <div className="available-row">
                <span>Available to withdraw</span>
                <b>{formatINR(wallet.balance)}</b>
              </div>
              {withdrawError && <Alert tone="danger">{withdrawError}</Alert>}
              <form onSubmit={submitWithdrawal} className="form">
                <Field label="Amount (₹)" hint={`Min ${formatINR(settings?.min_withdrawal ?? 100)}`}>
                  <Input
                    type="number"
                    inputMode="decimal"
                    name="withdraw_amount"
                    autoComplete="off"
                    value={wAmount}
                    onChange={(e) => setWAmount(e.target.value)}
                    placeholder="Enter amount"
                    min={1}
                    max={wallet.balance}
                  />
                </Field>
                <div className="form-two">
                  <Field label="UPI ID">
                    <Input
                      name="withdraw_upi"
                      autoComplete="off"
                      value={upi}
                      onChange={(e) => setUpi(e.target.value)}
                      placeholder="name@bank"
                      autoCapitalize="none"
                    />
                  </Field>
                  <Field label="Mobile number linked to UPI">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      name="withdraw_phone"
                      autoComplete="tel-national"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10 digit mobile"
                    />
                  </Field>
                </div>
                <Field label="Your UPI QR code" hint="Required so admin can verify the payee">
                  <label className="file-drop">
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setQr(e.target.files?.[0] ?? null)} />
                    <QrCode size={20} />
                    <span>{qr ? qr.name : 'Tap to upload your QR'}</span>
                  </label>
                </Field>
                <Button type="submit" block loading={withdrawBusy} icon={ArrowUpFromLine}>Request withdrawal</Button>
              </form>
              <div className="limit-note">
                <ShieldCheck size={14} /> Admin will verify your balance and pay manually. {holdHours === 0 ? 'Winner prizes are credited immediately.' : `Winner prizes have a ${holdHours}-hour hold.`}
              </div>
            </section>
          )}

          {tab === 'requests' && (
            <section className="card">
              <div className="card-head">
                <h2>Payment requests</h2>
                <button className="icon-btn" onClick={reload} aria-label="Refresh"><Clock size={17} /></button>
              </div>
              {loading ? (
                <Spinner label="Loading requests" />
              ) : requests.length === 0 ? (
                <Empty icon={Banknote} title="No payment requests" text="Deposits and withdrawals you request appear here with their status." />
              ) : (
                <div className="request-list">
                  {requests.map((r) => (
                    <div className="request-row" key={`${r.kind}-${r.id}`}>
                      <span className={`txn-icon ${r.kind === 'deposit' ? 'in' : 'out'}`}>
                        {r.kind === 'deposit' ? <ArrowDownToLine size={17} /> : <ArrowUpFromLine size={17} />}
                      </span>
                      <div className="request-main">
                        <b>{r.kind === 'deposit' ? 'Deposit' : 'Withdrawal'} · {formatINR(r.amount)}</b>
                        <small>{r.detail} · {formatDateTime(r.created_at)}</small>
                        {r.note && <em>Admin: {r.note}</em>}
                      </div>
                      <PaymentStatus status={r.status} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="card">
            <div className="card-head">
              <h2>Recent activity</h2>
              <Link to="/app/history">View all <ArrowRight size={14} /></Link>
            </div>
            {loading ? (
              <Spinner />
            ) : data && data.txns.length ? (
              <div className="txn-list">
                {data.txns.slice(0, 6).map((t) => <TxnRow key={t.id} txn={t} />)}
              </div>
            ) : (
              <Empty icon={History} title="No wallet activity" text="Add money or join a tournament to see transactions." />
            )}
          </section>
        </div>

        <aside className="wallet-side">
          <section className="card">
            <div className="card-head"><h2>Wallet breakdown</h2></div>
            <div className="breakdown">
              <div><span>Available</span><b>{formatINR(wallet.balance)}</b></div>
              <div><span>Locked prizes</span><b>{formatINR(wallet.locked)}</b></div>
              <div className="total"><span>Total</span><b>{formatINR(wallet.balance + wallet.locked)}</b></div>
            </div>
            <div className="breakdown-note"><Lock size={13} /> {holdHours === 0 ? 'Winner prizes are credited immediately with no hold.' : `Winner prizes are held for ${holdHours} hour${holdHours === 1 ? '' : 's'}, then unlock automatically.`}</div>
          </section>

          <section className="card">
            <div className="card-head"><h2>Payment limits</h2></div>
            <ul className="side-list">
              <li><span>Max requests</span><b>5 / 24h</b></li>
              <li><span>Request gap</span><b>30 min</b></li>
              <li><span>Min deposit</span><b>{formatINR(settings?.min_deposit ?? 10)}</b></li>
              <li><span>Min withdrawal</span><b>{formatINR(settings?.min_withdrawal ?? 100)}</b></li>
            </ul>
            <div className="breakdown-note"><AlertCircle size={13} /> Fake UTRs are rejected and can trigger a ban or wanted-list entry.</div>
          </section>

          {settings?.razorpay_enabled || settings?.stripe_enabled ? (
            <section className="card gateway-card">
              <span className="quick-icon blue"><BadgeIndianRupee size={19} /></span>
              <div>
                <b>Online gateway</b>
                <small>Configured by admin. Use manual UPI above if the gateway button is not shown.</small>
              </div>
            </section>
          ) : (
            <section className="card gateway-card">
              <span className="quick-icon green"><Smartphone size={19} /></span>
              <div>
                <b>UPI only (manual)</b>
                <small>Pay to the admin UPI, then submit your UTR. No card or OTP is ever requested.</small>
              </div>
            </section>
          )}

          <section className="card">
            <div className="card-head"><h2>Why the prize hold?</h2></div>
            <p className="small-copy">
              {holdHours === 0
                ? 'Winner prizes are credited immediately. Admins can still audit proof and reverse fraudulent payouts.'
                : `Winner prizes stay locked for ${holdHours} hour${holdHours === 1 ? '' : 's'} so admins and checkers can catch fake screenshots or collusion before money leaves the platform. The hold releases automatically.`}
            </p>
            <div className="mini-trust">
              <span><TrendingUp size={14} /> Transparent ledger</span>
              <span><ShieldCheck size={14} /> Dispute safe</span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
