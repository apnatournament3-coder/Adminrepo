import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { ensureNotificationPermission, showLocalNotification } from '../lib/notify'

const PROMOS = [
  { title: '🔥 Match is heating up!', body: 'A tournament is live now. Join and win.' },
  { title: '🎮 Squad ready?', body: 'A new match is waiting. Lock in your entry.' },
  { title: '💰 The prize pool is ready', body: 'Do not miss today’s tournament. Join now.' },
  { title: '⚡ Join fast', body: 'Lock your seat before the slots fill up.' },
  { title: '🏆 Become the champion', body: 'Show your skill and claim the winner prize.' },
  { title: '🎯 Today’s chance', body: 'A tournament is available now. Enter now.' },
  { title: '🕹️ Match starting soon', body: 'Get ready, entries are still open.' },
  { title: '🚀 Hurry up!', body: 'Only a few slots are left. Join now.' },
  { title: '💥 Time to win', body: 'The tournament is open. Play your best.' },
  { title: '🎲 Luck + skill', body: 'Today’s match could be yours. Join now.' },
  { title: '📢 Match alert', body: 'A tournament is available. Keep your wallet ready.' },
  { title: '🥇 Become a top player', body: 'Enter and put your name on the leaderboard.' },
  { title: '🔥 New match open', body: 'The tournament is open now. Tap join and play.' },
  { title: '💸 Small entry, big chance', body: 'A tournament is open. Give it a try today.' },
  { title: '🎉 New chance unlocked', body: 'Another tournament is ready. Do not miss it.' },
]

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function AutoPromo() {
  const { session, settings } = useAuth()
  const location = useLocation()
  const lastSent = useRef(0)
  const seenTournamentIds = useRef<Set<string>>(new Set())
  const firstLoad = useRef(true)

  useEffect(() => {
    if (!session?.user?.id) return
    if (settings?.auto_notify === false) return
    const uid = session.user.id

    const canSendLocal = () => {
      const key = `promo_count_${uid}_${todayKey()}`
      const count = Number(localStorage.getItem(key) || '0')
      return count < 2
    }

    const markSentLocal = () => {
      const key = `promo_count_${uid}_${todayKey()}`
      const count = Number(localStorage.getItem(key) || '0')
      localStorage.setItem(key, String(count + 1))
      lastSent.current = Date.now()
    }

    const trySend = async (kind: 'promo' | 'new_tournament', title: string, body: string) => {
      if (!navigator.onLine) return
      if (!canSendLocal()) return
      if (Date.now() - lastSent.current < 5 * 60 * 1000) return
      try {
        const { data, error } = await supabase.rpc('create_auto_notification', {
          p_title: title,
          p_body: body,
          p_link: '/app/tournaments',
          p_kind: kind,
        })
        if (error) return
        const res = data as { sent?: boolean }
        if (res?.sent) {
          markSentLocal()
        }
      } catch {
        /* ignore */
      }
    }

    const checkTournaments = async (announceNew: boolean) => {
      try {
        const { data } = await supabase
          .from('tournaments')
          .select('id,status,start_time,created_at,title')
          .in('status', ['upcoming', 'full', 'live'])
          .order('created_at', { ascending: false })
          .limit(10)
        const rows = data ?? []
        if (!rows.length) return

        // Detect new tournament created after first load.
        if (announceNew && !firstLoad.current) {
          const newOne = rows.find((r) => !seenTournamentIds.current.has(r.id))
          if (newOne) {
            await trySend('new_tournament', '🆕 New tournament is live!', `${newOne.title || 'A new match'} is available now. Join in!`)
          }
        }
        rows.forEach((r) => seenTournamentIds.current.add(r.id))
        firstLoad.current = false

        // Random promo when tournament available.
        if (Math.random() < 0.35) {
          const pick = PROMOS[Math.floor(Math.random() * PROMOS.length)]
          await trySend('promo', pick.title, pick.body)
        }
      } catch {
        /* ignore */
      }
    }

    void ensureNotificationPermission()
    // initial delay random 20-60s after user is in app
    const initial = window.setTimeout(() => { void checkTournaments(false) }, 20000 + Math.floor(Math.random() * 40000))
    const interval = window.setInterval(() => { void checkTournaments(true) }, 10 * 60 * 1000)

    return () => {
      window.clearTimeout(initial)
      window.clearInterval(interval)
    }
  }, [session?.user?.id, location.pathname, settings?.auto_notify])

  return null
}
