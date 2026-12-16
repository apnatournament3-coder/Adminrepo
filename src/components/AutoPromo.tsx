import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { ensureNotificationPermission, showLocalNotification } from '../lib/notify'

const PROMOS = [
  { title: '🔥 Match garam hai!', body: 'Tournament live hai. Abhi join karo aur jeeto.' },
  { title: '🎮 Squad ready hai?', body: 'Naya match wait kar raha hai. Entry pakdo.' },
  { title: '💰 Prize pool bol raha hai', body: 'Aaj ka tournament miss mat karo. Join now.' },
  { title: '⚡ Fast join karo', body: 'Slots bharne se pehle apni seat lock karo.' },
  { title: '🏆 Champion bano', body: 'Skill dikhao aur winner prize apna banao.' },
  { title: '🎯 Aaj ka mauka', body: 'Tournament available hai. Abhi entry lo.' },
  { title: '🕹️ Game shuru hone wala hai', body: 'Ready ho jao, match me entry open hai.' },
  { title: '🚀 Jaldi karo!', body: 'Kam slots bache hain. Abhi join karo.' },
  { title: '💥 Winner banne ka time', body: 'Tournament open hai. Apna game dikhao.' },
  { title: '🎲 Kismat + skill', body: 'Aaj ka match tumhara ho sakta hai. Join karo.' },
  { title: '📢 Match alert', body: 'Tournament available hai. Wallet ready rakho.' },
  { title: '🥇 Top player bano', body: 'Entry lo aur leaderboard pe apna naam banao.' },
  { title: '🔥 Free fire style entry', body: 'Match live/open hai. Abhi join button dabao.' },
  { title: '💸 Chhota entry, bada chance', body: 'Tournament open hai. Aaj try karo.' },
  { title: '🎉 New chance unlocked', body: 'Ek aur tournament ready hai. Miss mat karna.' },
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
            await trySend('new_tournament', '🆕 Naya tournament live!', `${newOne.title || 'New match'} abhi available hai. Join karo.`)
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
