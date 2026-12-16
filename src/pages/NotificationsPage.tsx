import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  CheckCheck,
  Info,
  ShieldAlert,
  Trophy,
  Wallet,
  CircleAlert,
  Megaphone,
  ArrowRight,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { getMyNotifications, markNotificationRead, markNotificationsRead } from '../lib/api'
import { useAsync } from '../hooks/useAsync'
import { Badge, Button, Empty, PageHead, Spinner, Tabs } from '../components/ui'
import { errorMessage, timeAgo } from '../lib/utils'
import type { Notification } from '../lib/types'

type Tab = 'all' | 'unread'

const iconFor = (kind: Notification['kind']) => {
  switch (kind) {
    case 'success':
      return Trophy
    case 'payment':
      return Wallet
    case 'match':
      return Info
    case 'warning':
      return CircleAlert
    case 'ban':
      return ShieldAlert
    case 'admin':
      return Megaphone
    default:
      return Bell
  }
}

export function NotificationsPage() {
  const { profile, unread, setUnread } = useAuth()
  const { success, toast } = useToast()
  const [tab, setTab] = useState<Tab>('all')
  const [marking, setMarking] = useState(false)
  const [items, setItems] = useState<Notification[]>([])

  const { data, loading, reload } = useAsync(async () => {
    if (!profile) return []
    return getMyNotifications(100)
  }, [profile?.id])

  useEffect(() => {
    if (data) setItems(data)
  }, [data])

  const filtered = useMemo(
    () => items.filter((n) => (tab === 'unread' ? !n.read : true)),
    [items, tab],
  )

  const markAll = async () => {
    setMarking(true)
    try {
      await markNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, read: true })))
      setUnread(0)
      success('All notifications marked as read.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setMarking(false)
    }
  }

  const openNotification = (n: Notification) => {
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)))
    if (!n.read) {
      setUnread((prev) => Math.max(0, prev - 1))
      markNotificationRead(n.id).catch(() => null)
    }
  }

  return (
    <div className="stack">
      <PageHead
        title="Notifications"
        sub="Match updates, payments, role changes and admin messages."
        right={
          <Button size="sm" variant="outline" icon={CheckCheck} onClick={markAll} loading={marking} disabled={unread === 0}>
            Mark all read
          </Button>
        }
      />

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'all', label: 'All', count: items.length },
          { id: 'unread', label: 'Unread', count: unread },
        ]}
      />

      {loading ? (
        <Spinner label="Loading notifications" />
      ) : filtered.length === 0 ? (
        <Empty
          icon={Bell}
          title={tab === 'unread' ? 'Nothing unread' : 'No notifications yet'}
          text="You will get updates here when you join, win, withdraw or get admin messages."
        />
      ) : (
        <div className="notif-list">
          {filtered.map((n) => {
            const Icon = iconFor(n.kind)
            const body = (
              <>
                <span className={`notif-icon kind-${n.kind}`}>
                  <Icon size={18} />
                </span>
                <div className="notif-main">
                  <div className="notif-title">
                    <b>{n.title}</b>
                    {!n.read && <i className="unread-dot" />}
                  </div>
                  <p>{n.body}</p>
                  <small>{timeAgo(n.created_at)}</small>
                </div>
                {n.link && <ArrowRight size={16} className="notif-arrow" />}
              </>
            )
            return n.link ? (
              <Link key={n.id} to={n.link} className={`notif-row ${!n.read ? 'unread' : ''}`} onClick={() => openNotification(n)}>
                {body}
              </Link>
            ) : (
              <button key={n.id} className={`notif-row ${!n.read ? 'unread' : ''}`} onClick={() => openNotification(n)}>
                {body}
              </button>
            )
          })}
        </div>
      )}

      <div className="content-hint">
        <Bell size={14} /> Room details unlock 5 minutes before your match. Keep notifications on.
      </div>
    </div>
  )
}
