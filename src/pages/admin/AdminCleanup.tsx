import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Power,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Trophy,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import {
  adminCleanupTournaments,
  adminCleanupTransactions,
  adminUpdateSettings,
  type CleanupTournamentsResult,
  type CleanupTransactionsResult,
} from '../../lib/api'
import { Alert, Badge, Button, Field, Input, Modal, PageHead, Switch } from '../../components/ui'
import { errorMessage } from '../../lib/utils'

const STATUS_OPTIONS: Array<{ value: string; label: string; hint: string }> = [
  { value: 'completed', label: 'Completed', hint: 'Finished and settled tournaments' },
  { value: 'cancelled', label: 'Cancelled', hint: 'Cancelled and refunded tournaments' },
  { value: 'disputed', label: 'Disputed', hint: 'Rejected results awaiting admin review' },
  { value: 'awaiting_verification', label: 'Awaiting verification', hint: 'Proof waiting for checker/admin' },
  { value: 'upcoming', label: 'Upcoming', hint: 'Not started yet (force required)' },
  { value: 'full', label: 'Slots full', hint: 'Full, not started (force required)' },
  { value: 'live', label: 'Live', hint: 'In progress (force required)' },
]

const ACTIVE_STATUSES = new Set(['upcoming', 'full', 'live', 'awaiting_verification', 'disputed'])

export function AdminCleanup() {
  const { profile, settings, refreshSettings } = useAuth()
  const { toast, success } = useToast()
  const [toggleBusy, setToggleBusy] = useState(false)
  const enabled = Boolean(settings?.enable_admin_cleanup)

  // Transactions cleanup
  const [txnDays, setTxnDays] = useState('30')
  const [txnUser, setTxnUser] = useState('')
  const [txnIncludeLocked, setTxnIncludeLocked] = useState(false)
  const [txnNoAgeLimit, setTxnNoAgeLimit] = useState(false)
  const [txnConfirm, setTxnConfirm] = useState(false)
  const [txnBusy, setTxnBusy] = useState(false)
  const [txnResult, setTxnResult] = useState<CleanupTransactionsResult | null>(null)

  // Tournaments cleanup
  const [statuses, setStatuses] = useState<string[]>(['completed', 'cancelled'])
  const [tourDays, setTourDays] = useState('30')
  const [tourNoAgeLimit, setTourNoAgeLimit] = useState(false)
  const [tourDeleteTxns, setTourDeleteTxns] = useState(true)
  const [tourForce, setTourForce] = useState(false)
  const [tourConfirm, setTourConfirm] = useState(false)
  const [tourBusy, setTourBusy] = useState(false)
  const [tourResult, setTourResult] = useState<CleanupTournamentsResult | null>(null)

  const selectedHasActive = useMemo(
    () => statuses.some((s) => ACTIVE_STATUSES.has(s)),
    [statuses],
  )

  const toggleStatus = (value: string) => {
    setStatuses((prev) => (prev.includes(value) ? prev.filter((s) => s !== value) : [...prev, value]))
  }

  const runTxnCleanup = async () => {
    if (!enabled) return toast('Data cleanup is turned off.', 'error')
    setTxnBusy(true)
    try {
      const olderThanDays = txnNoAgeLimit ? null : Number(txnDays)
      if (!txnNoAgeLimit && (!Number.isFinite(olderThanDays) || (olderThanDays as number) < 0)) {
        throw new Error('Enter a valid age in days (0 or more), or enable “No age limit”.')
      }
      const userId = txnUser.trim() || null
      if (userId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
        throw new Error('User ID must be a valid UUID (copy it from Users & roles).')
      }
      if (!olderThanDays && !userId && !txnIncludeLocked) {
        throw new Error('Choose an age limit or a specific user. Cleaning every transaction is not allowed.')
      }
      const res = await adminCleanupTransactions({
        olderThanDays,
        userId,
        includeLocked: txnIncludeLocked,
      })
      setTxnResult(res)
      setTxnConfirm(false)
      success(`Removed ${res.deleted} transaction${res.deleted === 1 ? '' : 's'}${res.released_locked ? ` and released ${res.released_locked} locked transaction${res.released_locked === 1 ? '' : 's'} to available balances first` : ''}.`)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setTxnBusy(false)
    }
  }

  const runTournamentCleanup = async () => {
    if (!enabled) return toast('Data cleanup is turned off.', 'error')
    setTourBusy(true)
    try {
      if (statuses.length === 0) throw new Error('Select at least one tournament status to clean.')
      if (selectedHasActive && !tourForce) {
        throw new Error('One or more selected statuses are active/pending. Enable the force option to include them.')
      }
      const olderThanDays = tourNoAgeLimit ? null : Number(tourDays)
      if (!tourNoAgeLimit && (!Number.isFinite(olderThanDays) || (olderThanDays as number) < 0)) {
        throw new Error('Enter a valid age in days (0 or more), or enable “No age limit”.')
      }
      const res = await adminCleanupTournaments({
        statuses,
        olderThanDays,
        deleteTransactions: tourDeleteTxns,
        force: tourForce,
      })
      setTourResult(res)
      setTourConfirm(false)
      success(`Removed ${res.tournaments} tournament${res.tournaments === 1 ? '' : 's'} and ${res.transactions} linked transaction${res.transactions === 1 ? '' : 's'}${res.released_locked ? ` (${res.released_locked} locked transaction${res.released_locked === 1 ? '' : 's'} released first)` : ''}.`)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setTourBusy(false)
    }
  }

  const txnSummary = txnNoAgeLimit
    ? 'All ages'
    : Number(txnDays) === 0
      ? 'Any transaction before right now'
      : `Older than ${txnDays} day${Number(txnDays) === 1 ? '' : 's'}`
  const tourSummary = tourNoAgeLimit
    ? 'All ages'
    : Number(tourDays) === 0
      ? 'Any tournament before right now'
      : `Older than ${tourDays} day${Number(tourDays) === 1 ? '' : 's'}`

  return (
    <div className="stack">
      <PageHead
        title="Data cleanup"
        sub="Permanently remove old test/fake tournament and wallet transaction data without breaking balances."
        right={<Badge tone="warn"><Database size={12} /> Admin only</Badge>}
      />

      <section className="card">
        <div className="card-head">
          <h2><Power size={17} /> Data cleanup master switch</h2>
          <Badge tone={enabled ? 'success' : 'danger'}>{enabled ? 'Enabled' : 'Off (safe)'}</Badge>
        </div>
        <p className="small-copy">
          Turn this OFF to block all cleanup and tournament-delete actions. When OFF, no data can be deleted from this page
          and admin delete actions are also blocked by the server.
        </p>
        <div className="gateway-row">
          <div>
            <b>Allow data cleanup / delete</b>
            <small>{enabled ? 'Cleanup tools are active. Turn off when you do not want any data deletion.' : 'All cleanup and delete actions are blocked right now.'}</small>
          </div>
          <Switch
            checked={enabled}
            onChange={async (v) => {
              setToggleBusy(true)
              try {
                await adminUpdateSettings({ enable_admin_cleanup: v })
                await refreshSettings()
                success(v ? 'Data cleanup enabled.' : 'Data cleanup turned off. No data can be deleted now.')
              } catch (err) {
                toast(errorMessage(err), 'error')
              } finally {
                setToggleBusy(false)
              }
            }}
            label="Enable data cleanup"
            disabled={toggleBusy}
          />
        </div>
        {!enabled && (
          <Alert tone="info" title="Cleanup is off">
            The sections below are disabled. Turn the master switch ON only when you intentionally want to delete old/test data.
          </Alert>
        )}
      </section>

      <Alert tone="warn" title="Use with care">
        Deletions are permanent and cannot be undone. The cleanup runs inside safe database functions: locked prize
        amounts that are deleted are first released into the player&apos;s available wallet balance, and all actions are
        recorded in the audit log. {profile?.is_admin ? 'Only admins with active admin access can run this.' : ''}
      </Alert>

      <section className="card">
        <div className="card-head">
          <h2><ReceiptText size={17} /> Old wallet transactions</h2>
          <Badge tone="info">Wallet ledger</Badge>
        </div>
        <p className="small-copy">
          Deletes rows from wallet transactions only. Wallet balances stay consistent: locked transactions can only be
          removed after their held amount is released back to the wallet. Deposits, withdrawals and audit logs are not
          touched.
        </p>
        <div className="form">
          <div className="gateway-row">
            <div>
              <b>No age limit</b>
              <small>Ignore the age field and match all transactions (use a user ID or a small scope to avoid deleting everything).</small>
            </div>
            <Switch checked={txnNoAgeLimit} onChange={setTxnNoAgeLimit} label="No age limit for transactions" disabled={!enabled} />
          </div>
          <div className="form-two">
            <Field label="Older than (days)" hint="Only transactions created before this many days ago are eligible.">
              <Input
                type="number"
                min={0}
                value={txnDays}
                disabled={!enabled || txnNoAgeLimit}
                onChange={(e) => setTxnDays(e.target.value)}
              />
            </Field>
            <Field label="Limit to user ID (optional)" hint="Paste a user's UUID from Users & roles to clean only that account.">
              <Input
                value={txnUser}
                onChange={(e) => setTxnUser(e.target.value)}
                placeholder="e.g. 00000000-0000-0000-0000-000000000000"
                disabled={!enabled}
              />
            </Field>
          </div>
          <div className="gateway-row">
            <div>
              <b>Include locked transactions (safe release)</b>
              <small>Before deleting locked prize/hold transactions, their held amount is released to the user&apos;s available balance and the matching wallet lock is cleared.</small>
            </div>
            <Switch checked={txnIncludeLocked} onChange={setTxnIncludeLocked} label="Include locked transactions" disabled={!enabled} />
          </div>

          {txnResult && (
            <Alert tone="success" title="Last transaction cleanup complete">
              <CheckCircle2 size={14} /> Deleted {txnResult.deleted} transaction{txnResult.deleted === 1 ? '' : 's'}
              {txnResult.released_locked > 0 ? ` · released ${txnResult.released_locked} locked transaction${txnResult.released_locked === 1 ? '' : 's'} to available balances first` : ' · no locked amounts needed release'}.
            </Alert>
          )}

          <Button type="button" variant="danger" icon={Trash2} onClick={() => setTxnConfirm(true)} disabled={!enabled || txnBusy}>
            Review & clean transactions
          </Button>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2><Trophy size={17} /> Old tournaments</h2>
          <Badge tone="info">Tournament data</Badge>
        </div>
        <p className="small-copy">
          Deletes tournaments with the selected statuses, along with their participants, payouts, room credentials,
          join passwords, promotions and optionally their linked wallet transactions. Active or pending tournaments are
          cancelled and their players refunded first. Before linked transactions are deleted, any locked prize amounts
          are released to the user&apos;s available wallet so balances stay accurate.
        </p>
        <div className="form">
          <Field label="Statuses to clean" hint="Select one or more tournament statuses.">
            <div className="check-list" style={{ marginTop: 6 }}>
              {STATUS_OPTIONS.map((opt) => (
                <label className="check-item" key={opt.value}>
                  <input
                    type="checkbox"
                    checked={statuses.includes(opt.value)}
                    onChange={() => toggleStatus(opt.value)}
                    disabled={!enabled}
                  />
                  <span>
                    <b>{opt.label}</b> <small className="muted-note">— {opt.hint}</small>
                  </span>
                </label>
              ))}
            </div>
          </Field>

          <div className="gateway-row">
            <div>
              <b>No age limit</b>
              <small>Ignore the age field and match all tournaments in the selected statuses.</small>
            </div>
            <Switch checked={tourNoAgeLimit} onChange={setTourNoAgeLimit} label="No age limit for tournaments" disabled={!enabled} />
          </div>
          <div className="form-two">
            <Field label="Older than (days)" hint="Uses the tournament creation date. 0 means any age.">
              <Input
                type="number"
                min={0}
                value={tourDays}
                disabled={!enabled || tourNoAgeLimit}
                onChange={(e) => setTourDays(e.target.value)}
              />
            </Field>
            <div className="gateway-row">
              <div>
                <b>Also delete linked transactions</b>
                <small>Removes entry fees, refunds, creation fees, boosts, payouts/share credits linked to these tournaments.</small>
              </div>
              <Switch checked={tourDeleteTxns} onChange={setTourDeleteTxns} label="Delete linked transactions" disabled={!enabled} />
            </div>
          </div>

          <div className="gateway-row">
            <div>
              <b>Force active / pending statuses</b>
              <small>Required if you selected upcoming, full, live, awaiting verification or disputed. Players are refunded automatically before the tournament is deleted.</small>
            </div>
            <Switch checked={tourForce} onChange={setTourForce} label="Force active statuses" disabled={!enabled} />
          </div>

          {selectedHasActive && (
            <Alert tone="warn" title="Active / pending statuses selected">
              <ShieldAlert size={14} /> Selected statuses include active or pending verification/dispute tournaments. Enable
              the force option to allow cleanup; each one is cancelled and refunded to its joined players before deletion.
            </Alert>
          )}

          {tourResult && (
            <Alert tone="success" title="Last tournament cleanup complete">
              <CheckCircle2 size={14} /> Tournaments {tourResult.tournaments} · Transactions {tourResult.transactions} ·
              Participants {tourResult.participants} · Payouts {tourResult.payouts} · Promotions {tourResult.promotions}
              {tourResult.released_locked > 0 ? ` · Locked txns released ${tourResult.released_locked}` : ''}
            </Alert>
          )}

          <Button type="button" variant="danger" icon={Trash2} onClick={() => setTourConfirm(true)} disabled={!enabled || tourBusy}>
            Review & clean tournaments
          </Button>
        </div>
      </section>

      <Modal
        open={txnConfirm}
        onClose={() => setTxnConfirm(false)}
        title="Delete wallet transactions?"
        sub="This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTxnConfirm(false)}>Cancel</Button>
            <Button variant="danger" icon={Trash2} loading={txnBusy} onClick={runTxnCleanup}>Delete transactions</Button>
          </>
        }
      >
        <div className="form">
          <Alert tone="danger" title="Permanent deletion">
            <AlertTriangle size={14} /> You are about to delete transactions matching:
          </Alert>
          <ul className="side-list">
            <li><span>Age</span><b>{txnSummary}</b></li>
            <li><span>User filter</span><b>{txnUser.trim() || 'All users'}</b></li>
            <li><span>Locked transactions</span><b>{txnIncludeLocked ? 'Included + held amount released to balance first' : 'Skipped'}</b></li>
          </ul>
          <p className="small-copy">
            Releasing a locked transaction moves the held amount into the user&apos;s available wallet before the row is removed,
            so balances remain accurate. Wallet deposits, withdrawals and audit logs are kept.
          </p>
        </div>
      </Modal>

      <Modal
        open={tourConfirm}
        onClose={() => setTourConfirm(false)}
        title="Delete tournaments?"
        sub="This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTourConfirm(false)}>Cancel</Button>
            <Button variant="danger" icon={Trash2} loading={tourBusy} onClick={runTournamentCleanup}>Delete tournaments</Button>
          </>
        }
      >
        <div className="form">
          <Alert tone="danger" title="Permanent deletion">
            <AlertTriangle size={14} /> Tournaments, participants, payouts, room credentials, passwords and promotions will be removed.
          </Alert>
          <ul className="side-list">
            <li><span>Statuses</span><b>{statuses.length ? statuses.join(', ') : 'None selected'}</b></li>
            <li><span>Age</span><b>{tourSummary}</b></li>
            <li><span>Linked transactions</span><b>{tourDeleteTxns ? 'Also deleted' : 'Kept'}</b></li>
            <li><span>Force active/pending</span><b>{tourForce ? 'Allowed' : 'Blocked unless only inactive'}</b></li>
          </ul>
          <p className="small-copy">
            <Clock size={13} /> Active/pending tournaments are cancelled and refunded before deletion. If linked
            transactions are deleted, locked prize amounts are moved to available balance first so wallets never lose money.
          </p>
          <p className="small-copy">
            <RefreshCw size={13} /> After cleanup, refresh Tournaments and Users to see updated counts.
          </p>
        </div>
      </Modal>

      <div className="content-hint">
        <Database size={14} /> Tip: clean completed/cancelled tournaments older than 30 days first, then check the result
        counts before widening the scope.
      </div>
    </div>
  )
}
