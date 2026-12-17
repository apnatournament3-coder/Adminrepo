import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
import { getMyNotifications, getUnreadNotificationCount, markNotificationRead, markNotificationsRead, subscribeToNotifications } from '../lib/api'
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
  const { profile, settings, unread, setUnread } = useAuth()
  const { success, toast } = useToast()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('all')
  const [marking, setMarking] = useState(false)
  const [items, setItems] = useState<Notification[]>([])

  const { data, loading, reload } = useAsync(async () => {
    if (!profile) return []
    return getMyNotifications(profile.id, 100)
  }, [profile?.id])

  useEffect(() => {
    if (data) setItems(data)
  }, [data])

  useEffect(() => {
    if (!profile) return
    return subscribeToNotifications(profile.id, (n) => {
      setItems((prev) => (prev.some((x) => x.id === n.id) ? prev : [n, ...prev].slice(0, 100)))
    })
  }, [profile?.id])

  const syncUnread = async () => {
    if (!profile) return
    try {
      setUnread(await getUnreadNotificationCount(profile.id))
    } catch {
      /* keep optimistic count */
    }
  }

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
      await syncUnread()
      success('All notifications marked as read.')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setMarking(false)
    }
  }

  const openNotification = async (n: Notification) => {
    if (n.read) {
      if (n.link) navigate(n.link)
      return
    }
    // Mark read on the server before navigating, otherwise the focus refresh
    // can reload the old unread flag and make the notification look unseen again.
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)))
    setUnread((prev) => Math.max(0, prev - 1))
    try {
      await markNotificationRead(n.id)
      if (n.link) navigate(n.link)
    } catch (err) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: false } : x)))
      setUnread((prev) => prev + 1)
      toast(errorMessage(err), 'error')
    }
  }

  const orgReveal = settings?.org_room_reveal_minutes ?? settings?.room_reveal_minutes_before_start ?? 5
  const userReveal = settings?.user_room_reveal_minutes ?? settings?.room_reveal_minutes_before_start ?? 5
  const revealCopy = orgReveal === userReveal
    ? `Room details unlock ${orgReveal} minutes before your match. Keep notifications on.`
    : `Room details unlock ${orgReveal} minutes before organiser matches and ${userReveal} minutes before user-created matches. Keep notifications on.`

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
          action={tab === 'unread' ? <Button size="sm" variant="outline" onClick={() => { setTab('all'); void reload() }}>View all notifications</Button> : undefined}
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
              <Link
                key={n.id}
                to={n.link}
                className={`notif-row ${!n.read ? 'unread' : ''}`}
                onClick={(e) => {
                  e.preventDefault()
                  void openNotification(n)
                }}
              >
                {body}
              </Link>
            ) : (
              <button key={n.id} className={`notif-row ${!n.read ? 'unread' : ''}`} onClick={() => void openNotification(n)}>
                {body}
              </button>
            )
          })}
        </div>
      )}

      <div className="content-hint">
        <Bell size={14} /> {revealCopy}
      </div>
    </div>
  )
}
