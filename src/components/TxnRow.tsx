import {
  ArrowDownToLine,
  ArrowUpRight,
  Banknote,
  Gift,
  HandCoins,
  Lock,
  RotateCcw,
  ShieldCheck,
  Ticket,
  Trophy,
  UserCog,
  Wallet,
  PlusCircle,
  Megaphone,
  type LucideIcon,
} from 'lucide-react'
import type { TxnKind, WalletTxn } from '../lib/types'
import { formatDateTime, formatINR, txnMeta } from '../lib/utils'
import { Badge } from './ui'

const icons: Record<TxnKind, LucideIcon> = {
  deposit: ArrowDownToLine,
  withdrawal: Banknote,
  withdrawal_refund: RotateCcw,
  entry_fee: Ticket,
  refund: RotateCcw,
  prize: Trophy,
  organiser_share: HandCoins,
  checker_share: ShieldCheck,
  admin_share: UserCog,
  admin_adjust: UserCog,
  bonus: Gift,
  penalty: Wallet,
  tournament_create_fee: PlusCircle,
  tournament_promotion: Megaphone,
}

export function TxnRow({ txn }: { txn: WalletTxn }) {
  const meta = txnMeta[txn.kind] ?? { label: txn.kind, sign: '+' as const, icon: 'deposit' }
  const Icon = icons[txn.kind] ?? Wallet
  const positive = txn.amount >= 0
  return (
    <div className="txn-row">
      <span className={`txn-icon ${positive ? 'in' : 'out'}`}>
        <Icon size={17} />
      </span>
      <div className="txn-main">
        <b>{meta.label}</b>
        <small>{txn.note || formatDateTime(txn.created_at)}</small>
        {txn.status === 'locked' && txn.release_at && (
          <span className="txn-locked"><Lock size={11} /> Unlocks {formatDateTime(txn.release_at)}</span>
        )}
      </div>
      <div className="txn-amount">
        <b className={positive ? 'green' : 'red'}>
          {positive ? '+' : '−'}{formatINR(Math.abs(txn.amount))}
        </b>
        <small>{formatDateTime(txn.created_at)}</small>
        {txn.status === 'locked' && <Badge tone="warn">Locked</Badge>}
      </div>
    </div>
  )
}

export function PaymentStatus({ status }: { status: string }) {
  const map: Record<string, { tone: 'warn' | 'success' | 'danger' | 'muted'; label: string }> = {
    pending: { tone: 'warn', label: 'Pending' },
    approved: { tone: 'success', label: 'Approved' },
    paid: { tone: 'success', label: 'Paid' },
    rejected: { tone: 'danger', label: 'Rejected' },
    credited: { tone: 'success', label: 'Credited' },
  }
  const meta = map[status] ?? { tone: 'muted' as const, label: status }
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

export function EmptyTxn() {
  return (
    <div className="mini-empty">
      <ArrowUpRight size={17} />
      <span>No transactions yet.</span>
    </div>
  )
}
