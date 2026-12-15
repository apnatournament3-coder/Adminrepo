import {
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  ChevronRight,
  Clipboard,
  Loader2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { cn, countdown, initials, statusMeta } from '../lib/utils'
import type { TournamentStatus } from '../lib/types'
import { Link } from 'react-router-dom'
import { useCountdown } from '../hooks/useAsync'

export function Logo({ size = 34, wordmark = false }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="logo-wrap">
      <img
        src="/logo.png"
        width={size}
        height={size}
        alt="Apka Tournament"
        className="logo-img"
      />
      {wordmark && (
        <span className="logo-word">
          <b>Apka</b> Tournament
        </span>
      )}
    </span>
  )
}

export function Avatar({
  name,
  url,
  size = 40,
}: {
  name?: string | null
  url?: string | null
  size?: number
}) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden
    >
      {url ? <img src={url} alt="" /> : initials(name)}
    </span>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger' | 'success' | 'soft'
  size?: 'sm' | 'md' | 'lg'
  block?: boolean
  loading?: boolean
  icon?: LucideIcon
}

export function Button({
  variant = 'primary',
  size = 'md',
  block,
  loading,
  icon: Icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={cn('btn', `btn-${variant}`, `btn-${size}`, block && 'btn-block', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={17} className="spin" /> : Icon ? <Icon size={17} /> : null}
      {children}
    </button>
  )
}

export function LinkButton({
  to,
  children,
  variant = 'outline',
  size = 'md',
  icon: Icon,
  block,
}: {
  to: string
  children: ReactNode
  variant?: ButtonProps['variant']
  size?: ButtonProps['size']
  icon?: LucideIcon
  block?: boolean
}) {
  return (
    <Link to={to} className={cn('btn', `btn-${variant}`, `btn-${size}`, block && 'btn-block')}>
      {Icon && <Icon size={17} />}
      {children}
    </Link>
  )
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label?: string
  hint?: string
  error?: string
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <div className="field">
      {label && (
        <label className="field-label" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  )
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn('input', props.className)} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn('input select', props.className)} />
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn('input textarea', props.className)} />
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  label?: string
}) {
  return (
    <button
      type="button"
      className={cn('switch', checked && 'is-on')}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

export function Badge({
  children,
  tone = 'muted',
  dot,
}: {
  children: ReactNode
  tone?: 'muted' | 'info' | 'success' | 'warn' | 'danger' | 'gold' | 'live' | 'brand' | 'dark'
  dot?: boolean
}) {
  return (
    <span className={`badge badge-${tone}`}>
      {dot && <i className="dot" />}
      {children}
    </span>
  )
}

export function StatusBadge({ status }: { status: TournamentStatus }) {
  const meta = statusMeta[status] ?? { label: status, tone: 'muted' }
  return (
    <Badge tone={meta.tone as any} dot={status === 'live'}>
      {meta.label}
    </Badge>
  )
}

export function Progress({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0
  return (
    <div className="progress" title={`${value}/${total} slots`}>
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner-wrap spinner-cute">
      <div className="loader-trophy">
        <img src="/logo.png" alt="Loading" className="loader-logo" />
        <span className="loader-glow" />
      </div>
      {label && <span>{label}</span>}
    </div>
  )
}

export function Empty({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon?: LucideIcon
  title: string
  text?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      {Icon && (
        <span className="empty-icon">
          <Icon size={26} />
        </span>
      )}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

export function Alert({
  tone = 'info',
  title,
  children,
  icon: Icon,
}: {
  tone?: 'info' | 'warn' | 'danger' | 'success' | 'brand'
  title?: string
  children?: ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className={`alert alert-${tone}`}>
      {Icon && <Icon size={18} />}
      <div>
        {title && <b>{title}</b>}
        {children && <p>{children}</p>}
      </div>
    </div>
  )
}

export function PageHead({
  title,
  sub,
  right,
  back,
}: {
  title: string
  sub?: string
  right?: ReactNode
  back?: string
}) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        {back && (
          <Link to={back} className="back-link">
            ← Back
          </Link>
        )}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {right && <div className="page-head-right">{right}</div>}
    </header>
  )
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  sub?: string
  icon?: LucideIcon
  tone?: 'default' | 'brand' | 'green' | 'gold' | 'blue' | 'red'
}) {
  return (
    <div className={`stat-card stat-${tone}`}>
      <div className="stat-top">
        <span>{label}</span>
        {Icon && (
          <span className="stat-icon">
            <Icon size={17} />
          </span>
        )}
      </div>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  )
}

export function Modal({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
  size = 'md',
  dismissable = true,
}: {
  open: boolean
  onClose: () => void
  title?: string
  sub?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  dismissable?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, dismissable])

  if (!open) return null

  return createPortal(
    <div className={cn('modal-backdrop', open && 'open')} onMouseDown={() => dismissable && onClose()}>
      <div
        className={cn('modal', `modal-${size}`)}
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {(title || dismissable) && (
          <div className="modal-head">
            <div>
              {title && <h3>{title}</h3>}
              {sub && <p>{sub}</p>}
            </div>
            {dismissable && (
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            )}
          </div>
        )}
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: Array<{ id: T; label: string; count?: number }>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="tabs" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          role="tab"
          aria-selected={value === item.id}
          className={cn('tab', value === item.id && 'active')}
          onClick={() => onChange(item.id)}
        >
          {item.label}
          {item.count !== undefined && <span className="tab-count">{item.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      /* ignore */
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }
  return (
    <button type="button" className="copy-btn" onClick={copy}>
      {copied ? <Check size={14} /> : <Clipboard size={14} />}
      {copied ? 'Copied' : label}
    </button>
  )
}

export function Countdown({
  target,
  prefix,
  className,
}: {
  target: string | Date | null | undefined
  prefix?: string
  className?: string
}) {
  const seconds = useCountdown(target)
  const label = target ? countdown(target) : '—'
  return (
    <span className={cn('countdown', className)} data-seconds={seconds}>
      {prefix && <em>{prefix}</em>}
      {label}
    </span>
  )
}

export function ListRow({
  icon,
  title,
  sub,
  right,
  to,
}: {
  icon?: ReactNode
  title: ReactNode
  sub?: ReactNode
  right?: ReactNode
  to?: string
}) {
  const inner = (
    <>
      {icon && <span className="list-row-icon">{icon}</span>}
      <span className="list-row-main">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      {right ?? (to ? <ChevronRight size={17} /> : null)}
    </>
  )
  return to ? (
    <Link to={to} className="list-row">
      {inner}
    </Link>
  ) : (
    <div className="list-row">{inner}</div>
  )
}
