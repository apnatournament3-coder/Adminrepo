import type { TournamentStatus, TxnKind } from './types'

export const APP_NAME = 'Apka Tournament'

export const APP_VERSION = (import.meta.env.VITE_APP_VERSION || '1.0.8').trim()

export function isVersionLower(current: string, min: string) {
  const parse = (v: string) => v.trim().replace(/^v/i,'').split('.').map((n) => parseInt(n, 10) || 0)
  const a = parse(current)
  const b = parse(min)
  const len = Math.max(a.length, b.length, 3)
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0
    const bv = b[i] ?? 0
    if (av < bv) return true
    if (av > bv) return false
  }
  return false
}

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

export function formatINR(value: number | string | null | undefined, withDecimals = false) {
  const n = Number(value ?? 0)
  const hasPaise = Math.round(n * 100) % 100 !== 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: withDecimals || hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)
}

export function formatNumber(value: number | string | null | undefined) {
  return new Intl.NumberFormat('en-IN').format(Number(value ?? 0))
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  const date = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
  return `${date}, ${time}`
}

export function formatTime(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
}

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return '—'
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  return formatDate(iso)
}

export function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function minStartTime(minutes = 10) {
  return toLocalInput(new Date(Date.now() + minutes * 60_000))
}

export function secondsLeft(target: string | Date) {
  return Math.floor((new Date(target).getTime() - Date.now()) / 1000)
}

export function countdown(target: string | Date) {
  const total = secondsLeft(target)
  if (total <= 0) return 'Starting now'
  const d = Math.floor(total / 86400)
  const h = Math.floor((total % 86400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`
  return `${s}s`
}

export function isBanned(bannedUntil: string | null, isBannedFlag: boolean) {
  if (!isBannedFlag) return false
  if (!bannedUntil) return true
  return new Date(bannedUntil).getTime() > Date.now()
}

export function banLabel(bannedUntil: string | null) {
  if (!bannedUntil) return 'Permanent'
  return `Until ${formatDateTime(bannedUntil)}`
}

export function initials(name: string | null | undefined) {
  if (!name) return 'AT'
  return name
    .split(/[\s_]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}

export const statusMeta: Record<TournamentStatus, { label: string; tone: string }> = {
  upcoming: { label: 'Upcoming', tone: 'info' },
  full: { label: 'Slots Full', tone: 'gold' },
  live: { label: 'Live', tone: 'live' },
  awaiting_verification: { label: 'Under Review', tone: 'warn' },
  disputed: { label: 'Disputed', tone: 'danger' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
}

export const txnMeta: Record<TxnKind, { label: string; sign: '+' | '-' | '±'; icon: string }> = {
  deposit: { label: 'Money added', sign: '+', icon: 'deposit' },
  withdrawal: { label: 'Withdrawal', sign: '-', icon: 'withdraw' },
  withdrawal_refund: { label: 'Withdrawal refunded', sign: '+', icon: 'refund' },
  entry_fee: { label: 'Tournament entry', sign: '-', icon: 'entry' },
  refund: { label: 'Match refund', sign: '+', icon: 'refund' },
  prize: { label: 'Winner prize', sign: '+', icon: 'trophy' },
  organiser_share: { label: 'Organiser earning', sign: '+', icon: 'share' },
  checker_share: { label: 'Checker earning', sign: '+', icon: 'shield' },
  admin_share: { label: 'Platform earning', sign: '+', icon: 'share' },
  admin_adjust: { label: 'Admin adjustment', sign: '±', icon: 'adjust' },
  bonus: { label: 'Bonus', sign: '+', icon: 'gift' },
  penalty: { label: 'Penalty', sign: '-', icon: 'alert' },
  tournament_create_fee: { label: 'Tournament creation fee', sign: '-', icon: 'fee' },
  tournament_promotion: { label: 'Tournament boost', sign: '-', icon: 'promo' },
}

export const gameTheme: Record<string, string> = {
  'free-fire': 'flame',
  freefire: 'flame',
  bgmi: 'battle',
  pubg: 'battle',
  'pubg-mobile': 'battle',
  ludo: 'ludo',
  carrom: 'carrom',
  cod: 'cod',
  valorant: 'valorant',
}

export function gameTone(game?: { slug?: string; name?: string } | null) {
  const slug = (game?.slug || game?.name || '').toLowerCase()
  const key = Object.keys(gameTheme).find((k) => slug.includes(k))
  return key ? gameTheme[key] : 'default'
}

export const roleLabel = {
  user: 'Player',
  organiser: 'Organiser',
  checker: 'Scam Checker',
  admin: 'Admin',
} as const

export function validateUsername(value: string) {
  return /^[a-zA-Z0-9_]{3,20}$/.test(value)
}

export function validateEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)
}

export function validatePhone(value: string) {
  return /^[6-9]\d{9}$/.test(value)
}

export function validateUtr(value: string) {
  return /^[A-Za-z0-9]{8,22}$/.test(value)
}

export function isHttpUrl(value: string) {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function errorMessage(err: unknown) {
  if (!err) return 'Something went wrong. Please try again.'
  if (typeof err === 'string') return err
  if (err instanceof Error) return err.message
  const maybe = err as { message?: string; error_description?: string; details?: string; hint?: string }
  return maybe.message || maybe.error_description || maybe.details || 'Something went wrong. Please try again.'
}

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function maskPhone(phone: string) {
  if (phone.length < 4) return phone
  return `${phone.slice(0, 2)}••••••${phone.slice(-2)}`
}

export function clampText(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

export function deviceLabel(userAgent: string | null | undefined) {
  if (!userAgent) return 'Unknown device'
  const ua = userAgent
  let browser = 'Browser'
  if (/Edg\//.test(ua)) browser = 'Edge'
  else if (/OPR\//.test(ua)) browser = 'Opera'
  else if (/CriOS\//.test(ua)) browser = 'Chrome on iOS'
  else if (/FxiOS\//.test(ua)) browser = 'Firefox on iOS'
  else if (/Chrome\//.test(ua)) browser = 'Chrome'
  else if (/Firefox\//.test(ua)) browser = 'Firefox'
  else if (/Safari\//.test(ua)) browser = 'Safari'
  let os = 'Unknown OS'
  if (/Android/.test(ua)) os = 'Android'
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS'
  else if (/Windows/.test(ua)) os = 'Windows'
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS'
  else if (/Linux/.test(ua)) os = 'Linux'
  return `${browser} on ${os}`
}

export function jwtSessionId(accessToken: string | null | undefined): string | null {
  if (!accessToken) return null
  try {
    const part = accessToken.split('.')[1]
    if (!part) return null
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { session_id?: string }
    return payload.session_id ?? null
  } catch {
    return null
  }
}
